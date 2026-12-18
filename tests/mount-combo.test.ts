import { describe, expect, it } from 'vitest';
import { assertInvariants, memDb, partId, registerShark, registerWizard } from './helpers';
import { registerPack } from '../src/core/services/collection';
import { listBuilds, mountCombo } from '../src/core/services/builds';
import { applyConfiguration, currentConfig } from '../src/core/services/assembly';
import { listPieces } from '../src/core/services/inventory';

const unit = (db: any, uid: string) => listPieces(db, { partId: partId(db, uid) })[0];

describe('Montar una combinación de Competitivo', () => {
  it('coge las piezas de otro Beyblade, libera las sobrantes y guarda la build sin duplicarla', () => {
    const db = memDb();
    const wiz = registerWizard(db, registerPack).beybladeIds[0];
    const shark = registerShark(db, registerPack).beybladeIds[0];
    // Combo "WizardRod 3-60 Low Flat": el ratchet y el bit están montados en SharkEdge.
    const pieces = { blade: unit(db, 'blade:wizardrod').id, ratchet: unit(db, 'ratchet:3-60').id, bit: unit(db, 'bit:low-flat').id };
    const r = mountCombo(db, { name: 'WizardRod 3-60LF', strategy: 'stamina', beybladeId: wiz, pieces, saveBuild: true });
    expect(currentConfig(db, wiz).map((c) => c.pieceId).sort()).toEqual(Object.values(pieces).sort());
    // SharkEdge se queda sólo con su Blade; 5-70 y Ball de Wizard quedan libres.
    expect(currentConfig(db, shark).map((c) => c.slot)).toEqual(['blade']);
    expect(unit(db, 'ratchet:5-70').state).toBe('free');
    expect(unit(db, 'bit:ball').state).toBe('free');
    expect(r.transfers).toHaveLength(2);
    expect(r.buildCreated).toBe(true);
    const b = listBuilds(db).find((x) => x.id === r.buildId)!;
    expect(b.name).toBe('WizardRod 3-60LF');
    expect(b.mode).toBe('theoretical');
    expect(b.strategy).toBe('stamina');
    // Montarla otra vez no crea otra build igual.
    const r2 = mountCombo(db, { name: 'WizardRod 3-60LF', beybladeId: wiz, pieces, saveBuild: true });
    expect(r2.buildCreated).toBe(false);
    expect(r2.buildId).toBe(r.buildId);
    expect(listBuilds(db)).toHaveLength(1);
    assertInvariants(db);
  });

  it('sin guardar build, y vaciando ranuras que la combinación no usa', () => {
    const db = memDb();
    const wiz = registerWizard(db, registerPack).beybladeIds[0];
    const shark = registerShark(db, registerPack).beybladeIds[0];
    // Montar en Wizard sólo con Blade + Bit (la ranura Ratchet de Wizard debe quedar libre).
    const r = mountCombo(db, { name: 'Prueba', beybladeId: wiz, pieces: { blade: unit(db, 'blade:sharkedge').id, bit: unit(db, 'bit:ball').id } });
    expect(r.buildId).toBeNull();
    expect(listBuilds(db)).toHaveLength(0);
    expect(currentConfig(db, wiz).map((c) => c.slot).sort()).toEqual(['bit', 'blade']);
    expect(unit(db, 'ratchet:5-70').state).toBe('free');
    expect(unit(db, 'blade:wizardrod').state).toBe('free');
    expect(currentConfig(db, shark).map((c) => c.slot).sort()).toEqual(['bit', 'ratchet']);
    assertInvariants(db);
  });
});

describe('Desmontar devolviendo cada pieza a su sitio', () => {
  it('dice a dónde vuelve cada pieza y la devuelve a su Beyblade de fábrica', async () => {
    const { previewDisassemble, disassemble } = await import('../src/core/services/assembly');
    const { buildMountedOn } = await import('../src/core/services/builds');
    const db = memDb();
    const wiz = registerWizard(db, registerPack).beybladeIds[0];
    const shark = registerShark(db, registerPack).beybladeIds[0];
    const pieces = { blade: unit(db, 'blade:wizardrod').id, ratchet: unit(db, 'ratchet:3-60').id, bit: unit(db, 'bit:low-flat').id };
    const m = mountCombo(db, { name: 'WizardRod 3-60LF', beybladeId: wiz, pieces, saveBuild: true });
    expect(buildMountedOn(db, m.buildId!)).toEqual([{ id: wiz, name: 'WizardRod 5-70B' }]);
    // Ocupar la ranura Bit de SharkEdge con la Ball suelta de Wizard: el Low Flat no podrá volver.
    applyConfiguration(db, shark, { bit: unit(db, 'bit:ball').id });
    const rows = previewDisassemble(db, wiz);
    const by = Object.fromEntries(rows.map((r) => [r.slot, r]));
    expect(by.blade).toMatchObject({ dest: 'own', homeId: wiz });
    expect(by.ratchet).toMatchObject({ dest: 'home', homeId: shark, homeName: 'SharkEdge 3-60LF', homeSlot: 'ratchet', packName: 'Pack SharkEdge' });
    expect(by.bit).toMatchObject({ dest: 'occupied', homeId: shark, occupiedBy: 'Ball' });
    const r = disassemble(db, wiz, { returnHome: true });
    expect(r.returned.map((x) => x.slot)).toEqual(['ratchet']);
    expect(currentConfig(db, wiz)).toHaveLength(0);
    expect(currentConfig(db, shark).map((c) => c.pieceId).sort()).toEqual([unit(db, 'blade:sharkedge').id, pieces.ratchet, unit(db, 'bit:ball').id].sort());
    expect(unit(db, 'bit:low-flat').state).toBe('free');
    expect(buildMountedOn(db, m.buildId!)).toEqual([]);
    assertInvariants(db);
  });

  it('sin devolver, todas las piezas quedan libres (comportamiento de siempre)', async () => {
    const { disassemble } = await import('../src/core/services/assembly');
    const db = memDb();
    const wiz = registerWizard(db, registerPack).beybladeIds[0];
    registerShark(db, registerPack);
    mountCombo(db, { name: 'X', beybladeId: wiz, pieces: { blade: unit(db, 'blade:wizardrod').id, ratchet: unit(db, 'ratchet:3-60').id, bit: unit(db, 'bit:ball').id } });
    const r = disassemble(db, wiz);
    expect(r.returned).toEqual([]);
    expect(unit(db, 'ratchet:3-60').state).toBe('free');
    assertInvariants(db);
  });
});
