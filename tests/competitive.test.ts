import { describe, expect, it } from 'vitest';
import { memDb, partId, registerWizard } from './helpers';
import { comboParts, unflatten, fetchMeta } from '../src/core/competitive/beywatch';
import { metaCombos, metaBlades, metaTournaments, metaTournament, storeMeta, buildFromCombo, updateMeta, importMetaSeed, metaStatus } from '../src/core/competitive/service';
import { registerPack } from '../src/core/services/collection';
import { applyConfiguration, currentConfig } from '../src/core/services/assembly';
import { getBuild } from '../src/core/services/builds';
import type { FetchLike } from '../src/core/sync/http';

/** Codificador mínimo al formato devalue (lo inverso de unflatten) para simular la fuente. */
function flatten(value: unknown): unknown[] {
  const out: unknown[] = [];
  const enc = (v: any): number => {
    if (v === undefined) return -1;
    if (v === null) return -2;
    const i = out.length;
    out.push(null);
    if (Array.isArray(v)) out[i] = v.map(enc);
    else if (typeof v === 'object') {
      const o: Record<string, number> = {};
      for (const k of Object.keys(v)) o[k] = enc(v[k]);
      out[i] = o;
    } else out[i] = v;
    return i;
  };
  enc(value);
  return out;
}
const page = (data: unknown) => JSON.stringify({ type: 'data', nodes: [{ type: 'data', data: flatten({}) }, { type: 'data', data: flatten(data) }] });

const P = (kind: string, name: string, extra: any = {}) => ({ id: `${kind}-${name}`, name, nameHasbro: null, shortName: null, kind, integratedSlot: null, type: null, ...extra });
const WIZ = { id: 'wizard-rod-5-70-ball', displayName: 'Wizard Rod 5-70B', blade: P('blade', 'Wizard Rod', { type: 'stamina' }), ratchet: P('ratchet', '5-70'), bit: P('bit', 'Ball', { shortName: 'B' }), overblade: null, lockchip: null, assist: null };
const SHARK = { id: 'shark-edge-3-60-low-flat', displayName: 'Shark Edge 3-60LF', blade: P('blade', 'Shark Edge', { type: 'attack' }), ratchet: P('ratchet', '3-60'), bit: P('bit', 'Low Flat'), overblade: null, lockchip: null, assist: null };
const HEXA = { ...WIZ, id: 'wizard-rod-9-60-hexa', displayName: 'Wizard Rod 9-60H', ratchet: P('ratchet', '9-60'), bit: P('bit', 'Hexa') };

function mockFetch(opts: { fail?: boolean } = {}): FetchLike {
  const res = (status: number, body: string) => ({ ok: status < 400, status, text: async () => body });
  return async (url) => {
    if (opts.fail) throw new Error('getaddrinfo ENOTFOUND');
    const u = new URL(url);
    if (u.pathname === '/combos/__data.json')
      return res(200, page({ scope: { tournaments: 10, entries: 30 }, combos: [
        { combo: WIZ, games: 20, wins: 9, conversion: 0.45, winShare: 0.3, pickRate: 0.22, tier: 'S' },
        { combo: SHARK, games: 12, wins: 3, conversion: 0.25, winShare: 0.1, pickRate: 0.13, tier: 'B' },
        { combo: HEXA, games: 8, wins: 4, conversion: 0.5, winShare: 0.13, pickRate: 0.09, tier: 'A' },
      ] }));
    if (u.pathname === '/__data.json')
      return res(200, page({ blades: [{ id: 'wizard-rod', name: 'Wizard Rod', nameHasbro: 'Wand Wizard', type: 'stamina', line: 'UX', integratedSlot: null, games: 28, wins: 13, conversion: 0.46, winShare: 0.4, pickRate: 0.3, tier: 'X', rank: 1, bestCombo: WIZ }] }));
    if (u.pathname === '/tournaments/__data.json')
      return res(200, page({ pageCount: 1, tournaments: [{ id: 't1', name: 'Torneo de prueba', date: '2026-12-01', region: 'eu', country: 'España', city: 'Madrid', format: '3on3', ruleset: 'standard', source: 'wbo-leagues', playerCount: 24, winnerCombos: [WIZ] }] }));
    if (u.pathname === '/tournaments/t1/__data.json')
      return res(200, page({ tournament: { id: 't1', name: 'Torneo de prueba', date: '2026-12-01', sourceUrl: 'https://leagues.worldbeyblade.org/tournaments/view/1' }, entries: [
        { placement: 2, playerName: 'B', combos: [SHARK] },
        { placement: 1, playerName: 'A', combos: [WIZ] },
      ] }));
    return res(404, '');
  };
}

describe('Fuente competitiva', () => {
  it('decodifica el formato de datos de la web', () => {
    expect(unflatten(flatten({ a: [1, { b: 'x' }], c: null }))).toEqual({ a: [1, { b: 'x' }], c: null });
  });

  it('traduce combinaciones CX y piezas integradas a las ranuras de la app', () => {
    const cx = comboParts({ lockchip: P('lockchip', 'Emperor'), blade: P('blade', 'Blast'), assist: P('assist', 'Heavy'), ratchet: P('ratchet', '9-60'), bit: P('bit', 'Kick'), overblade: null });
    expect(cx.map((p) => p.slot)).toEqual(['lock_chip', 'main_blade', 'assist_blade', 'ratchet', 'bit']);
    const expand = comboParts({ lockchip: P('lockchip', 'Ragna'), blade: P('blade', 'Rage'), overblade: P('overblade', 'Flow'), assist: P('assist', 'Heavy') });
    expect(expand.map((p) => p.slot)).toEqual(['lock_chip', 'metal_blade', 'over_blade', 'assist_blade']);
    const integ = comboParts({ blade: P('blade', 'Glory Valkyrie', { integratedSlot: 'ratchet' }), bit: P('bit', 'Kick') });
    expect(integ.map((p) => p.slot)).toEqual(['ratchet_blade', 'bit']);
  });

  it('guarda las cifras tal cual las publica la fuente', async () => {
    const db = memDb();
    await updateMeta(db, mockFetch());
    const c = metaCombos(db, { period: '90d' });
    expect(c.map((x) => [x.displayName, x.topCuts, x.wins, x.firstRate, x.usage, x.tier])).toEqual([
      ['Wizard Rod 5-70B', 20, 9, 0.45, 0.22, 'S'],
      ['Shark Edge 3-60LF', 12, 3, 0.25, 0.13, 'B'],
      ['Wizard Rod 9-60H', 8, 4, 0.5, 0.09, 'A'],
    ]);
    expect(metaBlades(db, 'all')[0]).toMatchObject({ name: 'Wizard Rod', tier: 'X', topCuts: 28, wins: 13 });
    expect(metaStatus(db).periods).toHaveLength(3);
  });

  it('cruza cada combinación con el inventario: ya montable, piezas en uso o piezas que faltan', async () => {
    const db = memDb();
    await updateMeta(db, mockFetch());
    // Sin colección: faltan todas
    expect(metaCombos(db, { period: '30d' })[0]).toMatchObject({ availability: 'missing', missing: ['Wizard Rod', '5-70', 'Ball'] });
    // "Wizard Rod" (wiki: WizardRod) se reconoce aunque se escriba distinto
    const w = registerWizard(db, registerPack).beybladeIds[0];
    let wiz = metaCombos(db, { period: '30d' }).find((c) => c.key === 'wizard-rod-5-70-ball')!;
    expect(wiz.parts.every((p) => p.partId)).toBe(true);
    expect(wiz.availability).toBe('owned'); // montadas en el propio Beyblade
    applyConfiguration(db, w, Object.fromEntries(currentConfig(db, w).map((c) => [c.slot, null])));
    wiz = metaCombos(db, { period: '30d' }).find((c) => c.key === 'wizard-rod-5-70-ball')!;
    expect(wiz.availability).toBe('ready');
    expect(metaCombos(db, { period: '30d', availability: 'buildable' }).map((c) => c.key)).toEqual(['wizard-rod-5-70-ball']);
    const hexa = metaCombos(db, { period: '30d' }).find((c) => c.key === 'wizard-rod-9-60-hexa')!;
    expect(hexa.missing).toEqual(['9-60', 'Hexa']);
  });

  it('crea una build teórica desde una combinación sin tocar el inventario', async () => {
    const db = memDb();
    await updateMeta(db, mockFetch());
    const before = Number(db.get<any>('SELECT COUNT(*) n FROM physical_pieces')!.n);
    const id = buildFromCombo(db, '90d', 'wizard-rod-5-70-ball');
    const b = getBuild(db, id);
    expect(b.mode).toBe('theoretical');
    expect(b.strategy).toBe('stamina');
    expect(b.components.map((c) => c.partId)).toEqual([partId(db, 'blade:wizardrod'), partId(db, 'ratchet:5-70'), partId(db, 'bit:ball')]);
    expect(Number(db.get<any>('SELECT COUNT(*) n FROM physical_pieces')!.n)).toBe(before);
  });

  it('descarga y guarda el top 3 de un torneo; sin conexión muestra lo guardado', async () => {
    const db = memDb();
    await updateMeta(db, mockFetch());
    expect(metaTournaments(db)[0]).toMatchObject({ name: 'Torneo de prueba', playerCount: 24 });
    const t = await metaTournament(db, mockFetch(), 't1');
    expect(t.top!.map((e) => [e.placement, e.player])).toEqual([[1, 'A'], [2, 'B']]);
    expect(t.sourceUrl).toBe('https://leagues.worldbeyblade.org/tournaments/view/1');
    // Ya en caché: funciona aunque falle la red
    const offline = await metaTournament(db, mockFetch({ fail: true }), 't1');
    expect(offline.top).toHaveLength(2);
  });

  it('si falla la red se informa y se conservan los datos anteriores', async () => {
    const db = memDb();
    await updateMeta(db, mockFetch());
    await expect(updateMeta(db, mockFetch({ fail: true }))).rejects.toThrow(/siguen disponibles/);
    expect(metaCombos(db, { period: 'all' })).toHaveLength(3);
  });

  it('los datos incluidos sólo se cargan si no hay ninguno', async () => {
    const db = memDb();
    const res = await fetchMeta({ fetch: mockFetch(), delayMs: 0 });
    expect(importMetaSeed(db, res)).toBe(true);
    expect(importMetaSeed(db, res)).toBe(false);
    storeMeta(db, res);
    expect(metaCombos(db, { period: '90d' })).toHaveLength(3);
  });
});
