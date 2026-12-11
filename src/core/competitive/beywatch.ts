/**
 * Fuente competitiva: BEYWATCH.GG — https://beywatch.gg
 *
 * Agrega los resultados públicos de torneos de la World Beyblade Organization (WBO):
 * hilo "Winning Combinations", WBO Leagues y la base comunitaria MetaBeys. Cada torneo
 * informa de su top 3 (1.º, 2.º y 3.º). No son torneos oficiales de Takara Tomy.
 *
 * Acceso: su robots.txt permite el rastreo. Se usan los puntos JSON de datos que la propia
 * web publica (`__data.json` de SvelteKit), con muy pocas peticiones por actualización
 * (~8), pausa entre ellas y caché local. Los datos se muestran siempre con atribución.
 */
import { getText, type SourceContext } from '../sync/http';
import type { Slot } from '../../shared/constants';

export const BEYWATCH_BASE = 'https://beywatch.gg';
export const BEYWATCH_SOURCE = {
  key: 'beywatch',
  name: 'BEYWATCH.GG (resultados de torneos WBO)',
  url: BEYWATCH_BASE,
  description: 'Estadísticas de torneos de la World Beyblade Organization: combinaciones del top 3, victorias, uso y tiers.',
};

export type MetaPeriod = '30d' | '90d' | 'all';
export const META_PERIODS: MetaPeriod[] = ['30d', '90d', 'all'];

/** Decodificador del formato "devalue" que usa SvelteKit en sus __data.json. */
export function unflatten(values: unknown[]): any {
  const cache = new Map<number, any>();
  const special: Record<number, any> = { [-1]: undefined, [-2]: null, [-3]: NaN, [-4]: Infinity, [-5]: -Infinity, [-6]: -0 };
  const h = (i: number): any => {
    if (i < 0) return special[i];
    if (cache.has(i)) return cache.get(i);
    const v = values[i];
    if (v === null || typeof v !== 'object') {
      cache.set(i, v);
      return v;
    }
    if (Array.isArray(v)) {
      if (typeof v[0] === 'string') {
        const out = v[0] === 'Date' ? String(v[1]) : null;
        cache.set(i, out);
        return out;
      }
      const a: any[] = [];
      cache.set(i, a);
      for (const x of v) a.push(h(x as number));
      return a;
    }
    const o: Record<string, any> = {};
    cache.set(i, o);
    for (const k of Object.keys(v)) o[k] = h((v as any)[k]);
    return o;
  };
  return h(0);
}

/** Devuelve el último nodo de datos de una respuesta __data.json. */
export function pageData(json: any): any {
  const nodes = (json?.nodes ?? []).filter((n: any) => n && n.type === 'data');
  if (!nodes.length) throw new Error('Respuesta sin datos (¿ha cambiado el formato de la web?)');
  return unflatten(nodes[nodes.length - 1].data);
}

export interface MetaPart {
  slot: Slot;
  name: string;
  nameHasbro: string | null;
  shortName: string | null;
  type: string | null;
}

/** Convierte una combinación de BEYWATCH en ranuras del modelo de la aplicación. */
export function comboParts(c: any): MetaPart[] {
  if (!c) return [];
  const out: MetaPart[] = [];
  const add = (p: any, slot: Slot) => p && out.push({ slot, name: String(p.name), nameHasbro: p.nameHasbro ?? null, shortName: p.shortName ?? null, type: p.type ?? null });
  const hasCx = !!c.lockchip;
  add(c.lockchip, 'lock_chip');
  if (c.blade) {
    if (c.blade.integratedSlot === 'ratchet') add(c.blade, 'ratchet_blade');
    else if (hasCx && c.overblade) add(c.blade, 'metal_blade');
    else if (hasCx) add(c.blade, 'main_blade');
    else add(c.blade, 'blade');
  }
  add(c.overblade, 'over_blade');
  add(c.assist, 'assist_blade');
  add(c.ratchet, 'ratchet');
  if (c.bit) add(c.bit, c.bit.integratedSlot === 'ratchet' ? 'ratchet_bit' : 'bit');
  return out;
}

export interface MetaComboRecord {
  key: string;
  displayName: string;
  parts: MetaPart[];
  bladeType: string | null;
  topCuts: number;
  wins: number;
  firstRate: number | null;
  winShare: number | null;
  usage: number | null;
  tier: string | null;
  rank: number;
}

export interface MetaBladeRecord {
  key: string;
  name: string;
  nameHasbro: string | null;
  type: string | null;
  line: string | null;
  integrated: string | null;
  topCuts: number;
  wins: number;
  firstRate: number | null;
  winShare: number | null;
  usage: number | null;
  tier: string | null;
  rank: number;
  bestCombo: { key: string; displayName: string; parts: MetaPart[] } | null;
}

export interface MetaTournamentRecord {
  id: string;
  name: string;
  date: string | null;
  region: string | null;
  country: string | null;
  city: string | null;
  format: string | null;
  ruleset: string | null;
  playerCount: number | null;
  origin: string | null;
  sourceUrl: string | null;
  winner: { displayName: string; parts: MetaPart[] }[];
  top?: { placement: number; player: string | null; combos: { displayName: string; parts: MetaPart[] }[] }[];
}

export interface MetaPeriodResult {
  period: MetaPeriod;
  scope: any;
  combos: MetaComboRecord[];
  blades: MetaBladeRecord[];
}

export interface MetaFetchResult {
  periods: MetaPeriodResult[];
  tournaments: MetaTournamentRecord[];
  failures: { ref: string; error: string }[];
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function mapCombo(x: any, i: number): MetaComboRecord {
  return {
    key: String(x.combo?.id ?? x.combo?.displayName ?? i),
    displayName: String(x.combo?.displayName ?? '—'),
    parts: comboParts(x.combo),
    bladeType: x.combo?.blade?.type ?? null,
    topCuts: Number(x.games ?? 0),
    wins: Number(x.wins ?? 0),
    firstRate: num(x.conversion),
    winShare: num(x.winShare),
    usage: num(x.pickRate),
    tier: x.tier ?? null,
    rank: i + 1,
  };
}

export function mapBlade(x: any, i: number): MetaBladeRecord {
  return {
    key: String(x.id ?? x.name),
    name: String(x.name),
    nameHasbro: x.nameHasbro ?? null,
    type: x.type ?? null,
    line: x.line ?? null,
    integrated: x.integratedSlot ?? null,
    topCuts: Number(x.games ?? 0),
    wins: Number(x.wins ?? 0),
    firstRate: num(x.conversion),
    winShare: num(x.winShare),
    usage: num(x.pickRate),
    tier: x.tier ?? null,
    rank: i + 1,
    bestCombo: x.bestCombo ? { key: String(x.bestCombo.id), displayName: String(x.bestCombo.displayName), parts: comboParts(x.bestCombo) } : null,
  };
}

export function mapTournament(t: any): MetaTournamentRecord {
  return {
    id: String(t.id),
    name: String(t.name ?? t.id),
    date: t.date ?? null,
    region: t.region ?? null,
    country: t.country ?? null,
    city: t.city ?? null,
    format: t.format ?? null,
    ruleset: t.ruleset ?? null,
    playerCount: num(t.playerCount),
    origin: t.source ?? null,
    sourceUrl: t.sourceUrl ?? null,
    winner: (t.winnerCombos ?? []).map((c: any) => ({ displayName: String(c.displayName), parts: comboParts(c) })),
  };
}

const periodQuery = (p: MetaPeriod) => {
  if (p === '30d') return 'range=30d';
  if (p === '90d') return `from=${new Date(Date.now() - 90 * 86400e3).toISOString().slice(0, 10)}`;
  return '';
};

async function data(ctx: SourceContext, path: string): Promise<any> {
  const text = await getText(ctx, `${BEYWATCH_BASE}${path}`);
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('La respuesta no es JSON (la web puede estar bloqueando el acceso o haber cambiado).');
  }
  return pageData(json);
}

/** Descarga las estadísticas de los tres periodos y los torneos más recientes (~9 peticiones). */
export async function fetchMeta(ctx: SourceContext, opts: { tournamentPages?: number } = {}): Promise<MetaFetchResult> {
  const out: MetaFetchResult = { periods: [], tournaments: [], failures: [] };
  for (const period of META_PERIODS) {
    const q = periodQuery(period);
    try {
      ctx.progress?.(`Competitivo: combinaciones (${period === 'all' ? 'histórico' : period})…`);
      const combos = await data(ctx, `/combos/__data.json${q ? '?' + q : ''}`);
      ctx.progress?.(`Competitivo: Blades (${period === 'all' ? 'histórico' : period})…`);
      const home = await data(ctx, `/__data.json${q ? '?' + q : ''}`);
      if (!Array.isArray(combos?.combos) || !Array.isArray(home?.blades)) throw new Error('Formato de datos inesperado');
      out.periods.push({ period, scope: combos.scope ?? null, combos: combos.combos.map(mapCombo), blades: home.blades.map(mapBlade) });
    } catch (e) {
      const msg = (e as Error).message;
      out.failures.push({ ref: `Estadísticas ${period}`, error: msg });
      // Sin conexión (no hay respuesta HTTP): no tiene sentido seguir intentándolo.
      if (!/^HTTP|JSON|Formato|datos/i.test(msg)) throw new Error(`Sin conexión con ${BEYWATCH_BASE}: ${msg}`);
    }
  }
  const pages = opts.tournamentPages ?? 3;
  for (let page = 1; page <= pages; page++) {
    try {
      ctx.progress?.(`Competitivo: torneos recientes (página ${page})…`);
      const d = await data(ctx, `/tournaments/__data.json${page > 1 ? '?page=' + page : ''}`);
      for (const t of d?.tournaments ?? []) out.tournaments.push(mapTournament(t));
      if (page >= Number(d?.pageCount ?? 1)) break;
    } catch (e) {
      out.failures.push({ ref: `Torneos página ${page}`, error: (e as Error).message });
      break;
    }
  }
  if (!out.periods.length && !out.tournaments.length) {
    throw new Error(out.failures.map((f) => `${f.ref}: ${f.error}`).join(' · ') || 'Sin datos');
  }
  return out;
}

/** Detalle de un torneo (1.º, 2.º y 3.º con sus mazos). */
export async function fetchTournamentDetail(ctx: SourceContext, id: string): Promise<MetaTournamentRecord> {
  const d = await data(ctx, `/tournaments/${encodeURIComponent(id)}/__data.json`);
  const t = mapTournament({ ...d.tournament, winnerCombos: [] });
  t.top = (d.entries ?? [])
    .map((e: any) => ({
      placement: Number(e.placement),
      player: e.playerName ?? null,
      combos: (e.combos ?? []).map((c: any) => ({ displayName: String(c.displayName), parts: comboParts(c) })),
    }))
    .sort((a: any, b: any) => a.placement - b.placement);
  t.winner = t.top?.find((x) => x.placement === 1)?.combos ?? [];
  return t;
}
