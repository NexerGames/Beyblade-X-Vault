import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEST_CATALOG, partId, registerWizard, tmpDir, assertInvariants } from './helpers';
import { VaultApp, createApi } from '../src/core/app';
import { registerPack } from '../src/core/services/collection';
import { applyConfiguration, currentConfig } from '../src/core/services/assembly';
import { addLoosePieces } from '../src/core/services/inventory';
import { exportCsv, inspectBackupFile } from '../src/core/services/backup';

function makeApp(dir: string) {
  const seedPath = path.join(dir, 'seed.json');
  fs.writeFileSync(seedPath, JSON.stringify(TEST_CATALOG));
  return new VaultApp(
    { dataDir: path.join(dir, 'data'), dbPath: path.join(dir, 'data', 'vault.db'), defaultBackupDir: path.join(dir, 'data', 'backups'), portable: false, seedPath },
    { fetch: async () => ({ ok: false, status: 0, text: async () => '' }), fetchBytes: async () => null },
  );
}

describe('Persistencia, copias e importación', () => {
  it('cerrar y reabrir conserva todos los datos', () => {
    const dir = tmpDir();
    let app = makeApp(dir);
    app.startup();
    const w = registerWizard(app.db, registerPack).beybladeIds[0];
    const [hexa] = addLoosePieces(app.db, { partId: partId(app.db, 'bit:hexa'), brandId: 1 });
    applyConfiguration(app.db, w, { bit: hexa.id });
    app.close();
    app = makeApp(dir);
    app.startup();
    expect(currentConfig(app.db, w).map((c) => c.partName)).toEqual(['WizardRod', '5-70', 'Hexa']);
    expect(Number(app.db.get<any>('SELECT COUNT(*) n FROM physical_pieces')!.n)).toBe(4);
    // La semilla no se reimporta si no ha cambiado
    expect(app.startupInfo.seed).toBeUndefined();
    app.close();
  });

  it('crea copias automáticas y manuales válidas, y restaura', () => {
    const dir = tmpDir();
    const app = makeApp(dir);
    app.startup();
    const api = createApi(app);
    registerWizard(app.db, registerPack);
    const b = api['backup.create']('manual');
    expect(fs.existsSync(b.filePath)).toBe(true);
    expect(inspectBackupFile(b.filePath).ok).toBe(true);
    expect(inspectBackupFile(b.filePath).counts.pieces).toBe(3);
    // Cambiamos datos después de la copia
    registerWizard(app.db, registerPack, 'Segundo');
    expect(Number(app.db.get<any>('SELECT COUNT(*) n FROM physical_pieces')!.n)).toBe(6);
    const r = api['backup.restore'](b.filePath);
    expect(fs.existsSync(r.safetyBackup)).toBe(true);
    expect(Number(app.db.get<any>('SELECT COUNT(*) n FROM physical_pieces')!.n)).toBe(3);
    expect(api['backup.integrity']().ok).toBe(true);
    // Hay copia de seguridad previa a la restauración
    expect(api['backup.list']().length).toBeGreaterThanOrEqual(2);
    app.close();
  });

  it('rechaza restaurar archivos que no son copias válidas', () => {
    const dir = tmpDir();
    const app = makeApp(dir);
    const bogus = path.join(dir, 'x.db');
    fs.writeFileSync(bogus, 'no soy sqlite');
    expect(() => app.restoreBackup(bogus)).toThrow(/no es válida/);
    // La base de datos sigue funcionando
    expect(app.db.integrityCheck().ok).toBe(true);
    app.close();
  });

  it('exporta todo a JSON y lo importa reconstruyendo la base de datos', () => {
    const dir = tmpDir();
    const app = makeApp(dir);
    app.startup();
    const api = createApi(app);
    const w = registerWizard(app.db, registerPack).beybladeIds[0];
    const img = api['images.save']({ data: new Uint8Array([137, 80, 78, 71, 1, 2, 3]), mime: 'image/png' });
    api['images.attach']('beyblade', w, img);
    api['builds.create']({ name: 'B1', mode: 'active', components: { blade: { partId: partId(app.db, 'blade:wizardrod') } } });
    const file = path.join(dir, 'export.json');
    api['data.exportJson'](file, true);
    const counts = (db: any) => ['collection_packs', 'physical_pieces', 'original_configuration_components', 'current_configurations', 'builds', 'reservations', 'history_events', 'images'].map((t) => Number(db.get(`SELECT COUNT(*) n FROM ${t}`).n));
    const before = counts(app.db);
    registerWizard(app.db, registerPack, 'Extra');
    api['data.importJson'](file);
    const after = counts(app.db);
    // history tiene 1 evento más (la propia restauración)
    expect(after.slice(0, 6)).toEqual(before.slice(0, 6));
    expect(after[7]).toBe(before[7]);
    expect(app.db.get<any>('SELECT image_id FROM collection_beyblades WHERE id = ?', w)!.image_id).toBe(img);
    assertInvariants(app.db);
    app.close();
  });

  it('exporta CSV de todas las secciones', () => {
    const dir = tmpDir();
    const app = makeApp(dir);
    app.startup();
    registerWizard(app.db, registerPack);
    for (const k of ['beyblades', 'pieces', 'packs', 'builds', 'history', 'catalog']) {
      const csv = exportCsv(app.db, k);
      expect(csv.startsWith('﻿')).toBe(true);
      expect(csv.split('\r\n').length).toBeGreaterThan(k === 'builds' ? 0 : 1);
    }
    expect(exportCsv(app.db, 'pieces')).toContain('WR-001;WizardRod;Blade;Takara Tomy');
    app.close();
  });

  it('la API pública expone todas las operaciones esperadas', () => {
    const dir = tmpDir();
    const app = makeApp(dir);
    const api = createApi(app);
    for (const k of ['collection.registerPack', 'assembly.restore', 'builds.create', 'sync.run', 'backup.create', 'data.exportJson', 'catalog.importFile', 'app.search']) {
      expect(typeof (api as any)[k]).toBe('function');
    }
    app.close();
  });
});
