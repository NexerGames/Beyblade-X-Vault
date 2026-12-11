import { describe, expect, it } from 'vitest';
import { assertInvariants, memDb, partId, registerShark, registerWizard } from './helpers';
import { registerPack } from '../src/core/services/collection';
import { createBuild, getBuild, updateBuild, duplicateBuild, deleteBuild, setBuildMode, sharedPartWarnings, assembleBuild, addBattle } from '../src/core/services/builds';
import { listPieces, addLoosePieces } from '../src/core/services/inventory';
import { applyConfiguration, currentConfig } from '../src/core/services/assembly';
import { globalSearch } from '../src/core/services/misc';

describe('Build Lab', () => {
  it('una build teórica no reserva ni bloquea piezas', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    const id = createBuild(db, {
      name: 'Wizard Rod Balance',
      mode: 'theoretical',
      components: { blade: { partId: partId(db, 'blade:wizardrod') }, ratchet: { partId: partId(db, 'ratchet:9-60') }, bit: { partId: partId(db, 'bit:hexa') } },
    });
    const b = getBuild(db, id);
    expect(b.configText).toBe('WizardRod / 9-60 / Hexa');
    expect(b.buildable).toBe(false);
    expect(b.missingParts).toEqual(['9-60', 'Hexa']);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM reservations')!.n)).toBe(0);
    expect(listPieces(db).every((p) => p.state !== 'reserved')).toBe(true);
  });

  it('varias builds teóricas pueden usar el mismo Blade y se avisa de piezas compartidas', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    for (const n of ['A', 'B']) createBuild(db, { name: n, components: { blade: { partId: partId(db, 'blade:wizardrod') } } });
    const w = sharedPartWarnings(db);
    expect(w[0].name).toBe('WizardRod');
    expect(w[0].builds).toBe(2);
    expect(w[0].shortage).toBe(true);
  });

  it('una build activa reserva unidades concretas y dos builds no pueden reservar la misma', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    const comps = { blade: { partId: partId(db, 'blade:wizardrod') }, ratchet: { partId: partId(db, 'ratchet:5-70') }, bit: { partId: partId(db, 'bit:ball') } };
    const a = createBuild(db, { name: 'Activa', mode: 'active', components: comps });
    const ba = getBuild(db, a);
    expect(ba.components.every((c) => c.pieceId)).toBe(true);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM reservations')!.n)).toBe(3);
    // Sin más unidades: la segunda build activa falla y no deja nada a medias
    expect(() => createBuild(db, { name: 'Otra', mode: 'active', components: comps })).toThrow(/No tienes ninguna unidad disponible/);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM builds')!.n)).toBe(1);
    // Con otra unidad de cada pieza sí se puede
    for (const uid of ['blade:wizardrod', 'ratchet:5-70', 'bit:ball']) addLoosePieces(db, { partId: partId(db, uid), brandId: 1 });
    const b = createBuild(db, { name: 'Otra', mode: 'active', components: comps });
    const ids = new Set([...getBuild(db, a).components, ...getBuild(db, b).components].map((c) => c.pieceId));
    expect(ids.size).toBe(6);
    // Prefiere piezas libres a piezas montadas
    expect(getBuild(db, b).components.every((c) => c.mountedIn === null)).toBe(true);
    expect(() => db.run('INSERT INTO reservations(piece_id, build_id) VALUES (?,?)', getBuild(db, a).components[0].pieceId, b)).toThrow(/UNIQUE/);
  });

  it('montar una pieza reservada por una build exige confirmación', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    const s = registerShark(db, registerPack).beybladeIds[0];
    const [hexa] = addLoosePieces(db, { partId: partId(db, 'bit:hexa'), brandId: 1 });
    createBuild(db, { name: 'Reserva', mode: 'active', components: { bit: { partId: partId(db, 'bit:hexa'), pieceId: hexa.id } } });
    expect(() => applyConfiguration(db, s, { bit: hexa.id })).toThrow(/reservada/);
    applyConfiguration(db, s, { bit: hexa.id }, { allowReserved: true });
    expect(currentConfig(db, s).find((c) => c.slot === 'bit')!.code).toBe(hexa.code);
    assertInvariants(db);
  });

  it('cambiar a teórica libera reservas; duplicar crea una teórica; eliminar libera reservas', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    const id = createBuild(db, { name: 'X', mode: 'active', components: { blade: { partId: partId(db, 'blade:wizardrod') } } });
    setBuildMode(db, id, 'theoretical');
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM reservations')!.n)).toBe(0);
    setBuildMode(db, id, 'active');
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM reservations')!.n)).toBe(1);
    const dup = duplicateBuild(db, id);
    expect(getBuild(db, dup).mode).toBe('theoretical');
    expect(getBuild(db, dup).name).toBe('X (copia)');
    deleteBuild(db, id);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM reservations')!.n)).toBe(0);
  });

  it('edita la build y monta una build activa en un Beyblade', () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const [r960] = addLoosePieces(db, { partId: partId(db, 'ratchet:9-60'), brandId: 1 });
    const id = createBuild(db, { name: 'Test', components: { ratchet: { partId: partId(db, 'ratchet:9-60') } } });
    updateBuild(db, id, { name: 'Test 2', mode: 'active', strategy: 'stamina', components: { ratchet: { partId: partId(db, 'ratchet:9-60') } } });
    expect(getBuild(db, id).components[0].pieceId).toBe(r960.id);
    assembleBuild(db, id, w);
    expect(currentConfig(db, w).find((c) => c.slot === 'ratchet')!.code).toBe(r960.code);
    addBattle(db, id, { battleDate: '2025-02-01', result: 'win', finishType: 'xtreme' });
    addBattle(db, id, { battleDate: '2025-02-01', result: 'loss' });
    expect(getBuild(db, id).record.winRate).toBe(0.5);
    assertInvariants(db);
  });
});

describe('Buscador', () => {
  it('encuentra piezas por nombre, abreviatura y código', () => {
    const db = memDb();
    registerWizard(db, registerPack);
    registerWizard(db, registerPack, 'Wizard 2');
    createBuild(db, { name: 'Con Wizard', components: { blade: { partId: partId(db, 'blade:wizardrod') } } });
    const ball = globalSearch(db, 'Ball');
    expect(ball.pieces.filter((p) => p.partName === 'Ball')).toHaveLength(2);
    const r = globalSearch(db, '5-70');
    expect(r.pieces.every((p) => p.partName === '5-70')).toBe(true);
    expect(r.pieces).toHaveLength(2);
    const wr = globalSearch(db, 'Wizard Rod');
    expect(wr.parts[0].name).toBe('WizardRod');
    expect(wr.beyblades.length).toBe(2);
    expect(wr.builds.length).toBe(1);
    expect(wr.products.some((p) => p.name === 'Test Starter')).toBe(true);
    expect(globalSearch(db, 'BIT-B-002').pieces).toHaveLength(1);
    expect(globalSearch(db, 'LF').parts.some((p) => p.name === 'Low Flat')).toBe(true);
  });
});
