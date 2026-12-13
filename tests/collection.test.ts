import { describe, expect, it } from 'vitest';
import { assertInvariants, memDb, partId, registerShark, registerWizard } from './helpers';
import { registerPack, getBeyblade, deleteBeyblade, correctOriginal, listBeyblades, getPack, deletePack } from '../src/core/services/collection';
import { applyConfiguration, previewRestore, restoreOriginal, swapSlot, compareConfigs, currentConfig, disassemble } from '../src/core/services/assembly';
import { addLoosePieces, listPieces, setPieceStatus, deletePiece } from '../src/core/services/inventory';
import { listHistory } from '../src/core/services/history';
import { VaultError } from '../src/core/util';

const pieceCount = (db: any) => Number(db.get('SELECT COUNT(*) n FROM physical_pieces').n);

describe('Registro de packs', () => {
  it('crea pack, Beyblade, unidades físicas, montaje original y actual', () => {
    const db = memDb();
    const r = registerWizard(db, registerPack);
    expect(r.beybladeIds).toHaveLength(1);
    expect(r.pieceCodes).toEqual(['WR-001', 'R570-001', 'BIT-B-001']);
    const bey = getBeyblade(db, r.beybladeIds[0]);
    expect(bey.original!.components.map((c) => c.partName)).toEqual(['WizardRod', '5-70', 'Ball']);
    expect(bey.current.map((c) => c.code)).toEqual(['WR-001', 'R570-001', 'BIT-B-001']);
    expect(bey.isOriginal).toBe(true);
    const pack = getPack(db, r.packId);
    expect(pack.pack.priceCents).toBe(1999);
    expect(pack.pieces).toHaveLength(3);
    expect(listHistory(db).items.some((h) => h.action === 'pack_added')).toBe(true);
    assertInvariants(db);
  });

  it('dos packs con el mismo Bit generan unidades físicas distintas', () => {
    const db = memDb();
    registerWizard(db, registerPack, 'Wizard A');
    registerWizard(db, registerPack, 'Wizard B');
    const balls = listPieces(db, { partId: partId(db, 'bit:ball') });
    expect(balls.map((b) => b.code)).toEqual(['BIT-B-001', 'BIT-B-002']);
    expect(new Set(balls.map((b) => b.originPackId)).size).toBe(2);
  });

  it('registra packs con varios Beyblades y piezas adicionales', () => {
    const db = memDb();
    const r = registerPack(db, {
      name: 'Dual Pack',
      brandId: 2,
      productType: 'dual_pack',
      beyblades: [
        { name: 'A', parts: { blade: partId(db, 'blade:wizardrod'), ratchet: partId(db, 'ratchet:9-60'), bit: partId(db, 'bit:hexa') } },
        { name: 'B', parts: { blade: partId(db, 'blade:sharkedge'), ratchet: partId(db, 'ratchet:3-60'), bit: partId(db, 'bit:low-flat') } },
      ],
      extraParts: [{ partId: partId(db, 'ratchet:5-70'), quantity: 2 }],
    });
    expect(r.beybladeIds).toHaveLength(2);
    expect(r.pieceCodes).toHaveLength(8);
    const pack = getPack(db, r.packId);
    expect(pack.extraPieces).toHaveLength(2);
    expect(pack.extraPieces.every((p) => p.state === 'free')).toBe(true);
  });

  it('rechaza piezas en ranuras incorrectas y no deja rastro (transacción)', () => {
    const db = memDb();
    expect(() =>
      registerPack(db, { name: 'Malo', brandId: 1, beyblades: [{ name: 'X', parts: { blade: partId(db, 'bit:ball') } }] }),
    ).toThrow(VaultError);
    expect(pieceCount(db)).toBe(0);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM collection_packs')!.n)).toBe(0);
  });
});

describe('Montaje original de fábrica', () => {
  it('es inmutable a nivel de base de datos', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    expect(() => db.run('UPDATE original_configuration_components SET part_id = part_id')).toThrow(/inmutable/);
    expect(() => db.run('DELETE FROM original_configuration_components')).toThrow(/no se puede eliminar/);
    expect(() => db.run('UPDATE original_configurations SET note = ?', 'x')).toThrow(/inmutable/);
  });

  it('cambiar piezas no modifica el original y la comparación lo refleja', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const [hexa] = addLoosePieces(db, { partId: partId(db, 'bit:hexa'), brandId: 1 });
    applyConfiguration(db, w, { bit: hexa.id });
    const bey = getBeyblade(db, w);
    expect(bey.original!.components.find((c) => c.slot === 'bit')!.partName).toBe('Ball');
    expect(bey.currentText).toBe('WizardRod / 5-70 / Hexa');
    const cmp = compareConfigs(db, w);
    expect(cmp.identical).toBe(false);
    expect(cmp.slots.find((s) => s.slot === 'bit')!.status).toBe('different');
    expect(cmp.slots.find((s) => s.slot === 'blade')!.status).toBe('same');
    // La Ball original queda libre en el inventario, no desaparece
    const ball = listPieces(db, { partId: partId(db, 'bit:ball') })[0];
    expect(ball.state).toBe('free');
    assertInvariants(db);
  });

  it('la corrección crea una nueva versión y conserva la anterior', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const cur = currentConfig(db, w);
    correctOriginal(
      db,
      w,
      { blade: { partId: cur[0].partId, pieceId: cur[0].pieceId }, ratchet: { partId: partId(db, 'ratchet:9-60') }, bit: { partId: cur[2].partId, pieceId: cur[2].pieceId } },
      'El ratchet real era 9-60',
    );
    const bey = getBeyblade(db, w);
    expect(bey.original!.version).toBe(2);
    expect(bey.originalVersions).toHaveLength(2);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM original_configuration_components')!.n)).toBe(6);
  });
});

describe('Intercambio de piezas', () => {
  it('no permite montar una pieza que ya está en otro Beyblade sin confirmación', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    const sharkRatchet = currentConfig(db, s).find((c) => c.slot === 'ratchet')!.pieceId!;
    try {
      applyConfiguration(db, w, { ratchet: sharkRatchet });
      throw new Error('debería fallar');
    } catch (e: any) {
      expect(e.code).toBe('conflict');
      expect(e.details.conflicts[0].beybladeName).toBe('SharkEdge 3-60LF');
    }
    // Nada cambió
    expect(currentConfig(db, w).find((c) => c.slot === 'ratchet')!.partName).toBe('5-70');
    expect(currentConfig(db, s).find((c) => c.slot === 'ratchet')!.partName).toBe('3-60');
  });

  it('con confirmación transfiere la pieza: la ranura del otro queda vacía y nada se duplica', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    const before = pieceCount(db);
    const sharkRatchet = currentConfig(db, s).find((c) => c.slot === 'ratchet')!.pieceId!;
    const res = applyConfiguration(db, w, { ratchet: sharkRatchet }, { allowTakeFromOther: true });
    expect(res.transfers).toHaveLength(1);
    expect(currentConfig(db, w).find((c) => c.slot === 'ratchet')!.partName).toBe('3-60');
    expect(currentConfig(db, s).find((c) => c.slot === 'ratchet')).toBeUndefined();
    expect(pieceCount(db)).toBe(before);
    expect(listPieces(db, { partId: partId(db, 'ratchet:5-70') })[0].state).toBe('free');
    expect(listHistory(db, { beybladeId: s }).items.some((h) => h.action === 'piece_transferred')).toBe(true);
    assertInvariants(db);
  });

  it('intercambia una ranura entre dos Beyblades', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    swapSlot(db, w, s, 'bit');
    expect(currentConfig(db, w).find((c) => c.slot === 'bit')!.partName).toBe('Low Flat');
    expect(currentConfig(db, s).find((c) => c.slot === 'bit')!.partName).toBe('Ball');
    assertInvariants(db);
  });

  it('la base de datos impide montar la misma pieza dos veces aunque se salte la lógica', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    const p = currentConfig(db, w)[0].pieceId;
    db.run('DELETE FROM current_configurations WHERE beyblade_id = ? AND slot = ?', s, 'blade');
    expect(() => db.run('INSERT INTO current_configurations(beyblade_id, slot, piece_id) VALUES (?,?,?)', s, 'blade', p)).toThrow(/UNIQUE/);
  });

  it('una pieza vendida se desmonta y no se puede volver a montar', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const bit = currentConfig(db, w).find((c) => c.slot === 'bit')!.pieceId!;
    setPieceStatus(db, bit, 'sold');
    expect(currentConfig(db, w).find((c) => c.slot === 'bit')).toBeUndefined();
    expect(() => applyConfiguration(db, w, { bit })).toThrow(/vendida/);
    expect(listPieces(db, { includeGone: true }).find((p) => p.id === bit)!.state).toBe('sold');
    assertInvariants(db);
  });

  it('desmontar deja todas las piezas libres', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    disassemble(db, w);
    expect(currentConfig(db, w)).toHaveLength(0);
    expect(listPieces(db).every((p) => p.state === 'free')).toBe(true);
  });
});

describe('Restaurar montaje original', () => {
  it('restaura cuando las piezas están libres', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const [hexa] = addLoosePieces(db, { partId: partId(db, 'bit:hexa'), brandId: 1 });
    applyConfiguration(db, w, { bit: hexa.id });
    const pv = previewRestore(db, w);
    expect(pv.slots.find((s) => s.slot === 'bit')!.status).toBe('free');
    restoreOriginal(db, w);
    expect(getBeyblade(db, w).isOriginal).toBe(true);
    expect(listPieces(db, { partId: partId(db, 'bit:hexa') })[0].state).toBe('free');
    expect(listHistory(db, { action: 'factory_restored' }).total).toBe(1);
    assertInvariants(db);
  });

  it('avisa si una pieza original está montada en otro Beyblade y sólo la toma con confirmación', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    swapSlot(db, w, s, 'ratchet'); // el 5-70 original de Wizard acaba en Shark
    const pv = previewRestore(db, w);
    const r = pv.slots.find((x) => x.slot === 'ratchet')!;
    expect(r.status).toBe('mounted_elsewhere');
    expect(r.beybladeName).toBe('SharkEdge 3-60LF');
    expect(() => restoreOriginal(db, w)).toThrow(/montadas en otros Beyblades/);
    expect(currentConfig(db, w).find((c) => c.slot === 'ratchet')!.partName).toBe('3-60');
    const before = pieceCount(db);
    // El 3-60 de fábrica de Shark queda libre al restaurar Wizard, así que Shark lo recupera.
    expect(r.refill?.beybladeName).toBe('SharkEdge 3-60LF');
    expect(r.refill?.partName).toBe('3-60');
    const res = restoreOriginal(db, w, { takeFromOthers: true });
    expect(getBeyblade(db, w).isOriginal).toBe(true);
    expect(getBeyblade(db, s).isOriginal).toBe(true);
    expect(res.refilled).toHaveLength(1);
    expect(pieceCount(db)).toBe(before);
    assertInvariants(db);
  });

  it('el otro Beyblade recupera su pieza de fábrica si está libre', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    // El Low Flat de Shark pasa a Wizard; el Ball de Wizard queda libre y Shark se queda sin bit.
    const lf = currentConfig(db, s).find((c) => c.slot === 'bit')!.pieceId!;
    applyConfiguration(db, w, { bit: lf }, { allowTakeFromOther: true });
    const pv = previewRestore(db, s);
    expect(pv.slots.find((x) => x.slot === 'bit')!.refill?.partName).toBe('Ball');
    restoreOriginal(db, s, { takeFromOthers: true });
    expect(getBeyblade(db, s).isOriginal).toBe(true);
    expect(getBeyblade(db, w).isOriginal).toBe(true);
    expect(listHistory(db, { beybladeId: w }).items.some((h: any) => /Pieza de fábrica devuelta/.test(h.summary))).toBe(true);
    assertInvariants(db);
  });

  it('si la pieza de fábrica del otro está montada en un tercero o reservada, su ranura queda vacía', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const s = registerShark(db, registerPack).beybladeIds[0];
    const w2 = registerWizard(db, registerPack, 'WizardRod 2').beybladeIds[0];
    const lf = currentConfig(db, s).find((c) => c.slot === 'bit')!.pieceId!;
    const ball = currentConfig(db, w).find((c) => c.slot === 'bit')!.pieceId!;
    applyConfiguration(db, w, { bit: lf }, { allowTakeFromOther: true });
    applyConfiguration(db, w2, { bit: ball }); // el Ball de fábrica de Wizard está en otro Beyblade
    const pv = previewRestore(db, s);
    expect(pv.slots.find((x) => x.slot === 'bit')!.refill).toBeNull();
    const res = restoreOriginal(db, s, { takeFromOthers: true });
    expect(res.refilled).toHaveLength(0);
    expect(currentConfig(db, w).find((c) => c.slot === 'bit')).toBeUndefined();
    expect(currentConfig(db, w2).find((c) => c.slot === 'bit')!.pieceId).toBe(ball);
    assertInvariants(db);
  });

  it('si la pieza original se vendió ofrece un sustituto y nunca inventa piezas', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const bit = currentConfig(db, w).find((c) => c.slot === 'bit')!.pieceId!;
    setPieceStatus(db, bit, 'lost');
    let pv = previewRestore(db, w);
    expect(pv.blockedSlots).toEqual(['bit']);
    expect(() => restoreOriginal(db, w, { useSubstitutes: true })).toThrow(/No están disponibles/);
    const [ball2] = addLoosePieces(db, { partId: partId(db, 'bit:ball'), brandId: 1 });
    pv = previewRestore(db, w);
    expect(pv.slots.find((s) => s.slot === 'bit')!.substitute!.id).toBe(ball2.id);
    restoreOriginal(db, w, { useSubstitutes: true });
    expect(currentConfig(db, w).find((c) => c.slot === 'bit')!.code).toBe(ball2.code);
    assertInvariants(db);
  });
});

describe('Borrados seguros', () => {
  it('eliminar un Beyblade elimina sus montajes y deja sus piezas libres', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    deleteBeyblade(db, w);
    expect(listBeyblades(db)).toHaveLength(0);
    expect(listPieces(db)).toHaveLength(3);
    expect(listPieces(db).every((p) => p.state === 'free')).toBe(true);
    // El guard de borrado de originales no queda activado
    expect(db.get('SELECT * FROM _guard')).toBeUndefined();
    assertInvariants(db);
  });

  it('no permite borrar una pieza que forma parte de un original', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const p = currentConfig(db, w)[0].pieceId!;
    expect(() => deletePiece(db, p)).toThrow(/montaje original/);
  });

  it('eliminar un pack con sus piezas conserva las que están en uso en otros Beyblades', () => {
    const db = memDb();
    const pw = registerWizard(db, registerPack);
    const s = registerShark(db, registerPack).beybladeIds[0];
    const wizardBit = currentConfig(db, pw.beybladeIds[0]).find((c) => c.slot === 'bit')!.pieceId!;
    applyConfiguration(db, s, { bit: wizardBit }, { allowTakeFromOther: true });
    const res = deletePack(db, pw.packId, { deletePieces: true });
    expect(res.kept).toEqual(['BIT-B-001']);
    expect(res.deleted.sort()).toEqual(['R570-001', 'WR-001']);
    expect(currentConfig(db, s).find((c) => c.slot === 'bit')!.code).toBe('BIT-B-001');
    assertInvariants(db);
  });
});
