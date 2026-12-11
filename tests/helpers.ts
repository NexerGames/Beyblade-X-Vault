import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openDb, type Db } from '../src/core/db';
import { ensureSources, importSeed } from '../src/core/sync/engine';
import type { CatalogFile } from '../src/core/catalog/records';

/**
 * Catálogo mínimo SÓLO PARA PRUEBAS. No se incluye en la aplicación.
 * (Los nombres coinciden con piezas reales para que las pruebas sean legibles.)
 */
export const TEST_CATALOG: CatalogFile = {
  format: 'beyblade-x-vault-catalog',
  version: 1,
  generatedAt: '2000-01-01T00:00:00Z',
  parts: [
    { uid: 'blade:wizardrod', kind: 'blade', name: 'WizardRod' },
    { uid: 'blade:sharkedge', kind: 'blade', name: 'SharkEdge' },
    { uid: 'ratchet:5-70', kind: 'ratchet', name: '5-70' },
    { uid: 'ratchet:9-60', kind: 'ratchet', name: '9-60' },
    { uid: 'ratchet:3-60', kind: 'ratchet', name: '3-60' },
    { uid: 'bit:ball', kind: 'bit', name: 'Ball', abbreviation: 'B' },
    { uid: 'bit:hexa', kind: 'bit', name: 'Hexa', abbreviation: 'H' },
    { uid: 'bit:low-flat', kind: 'bit', name: 'Low Flat', abbreviation: 'LF' },
  ],
  beyblades: [
    { uid: 'bey:wizardrod-5-70db', name: 'WizardRod 5-70B', parts: { blade: 'blade:wizardrod', ratchet: 'ratchet:5-70', bit: 'bit:ball' } },
    { uid: 'bey:sharkedge-3-60lf', name: 'SharkEdge 3-60LF', parts: { blade: 'blade:sharkedge', ratchet: 'ratchet:3-60', bit: 'bit:low-flat' } },
  ],
  products: [
    { uid: 'takara_tomy:TEST-01', brand: 'takara_tomy', code: 'TEST-01', name: 'Test Starter', productType: 'starter', contents: [{ beyblade: 'bey:wizardrod-5-70db' }] },
  ],
};

export function memDb(): Db {
  const db = openDb(':memory:');
  ensureSources(db);
  importSeed(db, TEST_CATALOG);
  return db;
}

export function partId(db: Db, uid: string): number {
  return db.get<any>('SELECT id FROM catalog_parts WHERE uid = ?', uid)!.id;
}

export function tmpDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bxv-test-'));
}

export function registerWizard(db: Db, registerPack: any, name = 'WizardRod 5-70B') {
  return registerPack(db, {
    name: 'Pack ' + name,
    brandId: 1,
    productType: 'starter',
    purchaseDate: '2025-01-10',
    priceCents: 1999,
    beyblades: [{ name, parts: { blade: partId(db, 'blade:wizardrod'), ratchet: partId(db, 'ratchet:5-70'), bit: partId(db, 'bit:ball') } }],
  });
}

export function registerShark(db: Db, registerPack: any) {
  return registerPack(db, {
    name: 'Pack SharkEdge',
    brandId: 2,
    productType: 'starter',
    beyblades: [{ name: 'SharkEdge 3-60LF', parts: { blade: partId(db, 'blade:sharkedge'), ratchet: partId(db, 'ratchet:3-60'), bit: partId(db, 'bit:low-flat') } }],
  });
}

/** Invariantes globales del inventario. */
export function assertInvariants(db: Db) {
  const dupMount = db.get<any>('SELECT piece_id, COUNT(*) n FROM current_configurations GROUP BY piece_id HAVING n > 1');
  if (dupMount) throw new Error('Pieza montada dos veces');
  const wrongKind = db.get<any>(`SELECT cc.* FROM current_configurations cc JOIN physical_pieces pp ON pp.id = cc.piece_id JOIN catalog_parts p ON p.id = pp.part_id WHERE p.kind <> cc.slot`);
  if (wrongKind) throw new Error('Pieza en ranura de otro tipo');
  const goneMounted = db.get<any>(`SELECT cc.* FROM current_configurations cc JOIN physical_pieces pp ON pp.id = cc.piece_id WHERE pp.status IN ('sold','lost')`);
  if (goneMounted) throw new Error('Pieza vendida/perdida montada');
  const fk = db.all('PRAGMA foreign_key_check');
  if (fk.length) throw new Error('Claves foráneas rotas: ' + JSON.stringify(fk));
}
