/**
 * Datos competitivos: almacenamiento local y cruce con la colección.
 * Nunca modifica el catálogo ni la colección; sólo crea builds teóricas si el usuario lo pide.
 */
import type { Db } from '../db';
import { nowIso } from '../db';
import { VaultError, parseJson, searchNorm } from '../util';
import { KIND_LABEL, type Slot } from '../../shared/constants';
import { ensurePart } from '../services/catalog';
import { createBuild } from '../services/builds';
import type { FetchLike } from '../sync/http';
import {
  BEYWATCH_SOURCE,
  fetchMeta,
  fetchTournamentDetail,
  type MetaFetchResult,
  type MetaPart,
  type MetaPeriod,
  type MetaTournamentRecord,
} from './beywatch';

import { tc } from '../i18n';

const SOURCE = BEYWATCH_SOURCE.key;

/** Guarda un resultado: sustituye la instantánea de cada periodo y añade/actualiza torneos. */
export function storeMeta(db: Db, res: MetaFetchResult, fetchedAt = nowIso()) {
  db.tx(() => {
    for (const p of res.periods) {
      db.run('DELETE FROM meta_snapshots WHERE period = ? AND source = ?', p.period, SOURCE);
      const sid = db.insert('INSERT INTO meta_snapshots(period, source, fetched_at, scope_json) VALUES (?,?,?,?)', p.period, SOURCE, fetchedAt, JSON.stringify(p.scope ?? null));
      for (const c of p.combos) {
        db.run(
          `INSERT OR REPLACE INTO meta_combos(snapshot_id, rank, combo_key, display_name, parts_json, blade_type, top_cuts, wins, first_rate, win_share, usage, tier) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          sid,
          c.rank,
          c.key,
          c.displayName,
          JSON.stringify(c.parts),
          c.bladeType,
          c.topCuts,
          c.wins,
          c.firstRate,
          c.winShare,
          c.usage,
          c.tier,
        );
      }
      for (const b of p.blades) {
        db.run(
          `INSERT OR REPLACE INTO meta_blades(snapshot_id, rank, blade_key, name, name_hasbro, blade_type, line, integrated, top_cuts, wins, first_rate, win_share, usage, tier, best_combo_json) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          sid,
          b.rank,
          b.key,
          b.name,
          b.nameHasbro,
          b.type,
          b.line,
          b.integrated,
          b.topCuts,
          b.wins,
          b.firstRate,
          b.winShare,
          b.usage,
          b.tier,
          JSON.stringify(b.bestCombo),
        );
      }
    }
    for (const t of res.tournaments) upsertTournament(db, t);
  });
}

function upsertTournament(db: Db, t: MetaTournamentRecord) {
  db.run(
    `INSERT INTO meta_tournaments(id, name, date, region, country, city, format, ruleset, player_count, origin, source_url, winner_json, top_json, fetched_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET name=excluded.name, date=excluded.date, region=excluded.region, country=excluded.country, city=excluded.city,
       format=excluded.format, ruleset=excluded.ruleset, player_count=excluded.player_count, origin=excluded.origin,
       source_url=COALESCE(excluded.source_url, meta_tournaments.source_url),
       winner_json=CASE WHEN excluded.winner_json <> '[]' THEN excluded.winner_json ELSE meta_tournaments.winner_json END,
       top_json=COALESCE(excluded.top_json, meta_tournaments.top_json), fetched_at=excluded.fetched_at`,
    t.id,
    t.name,
    t.date,
    t.region,
    t.country,
    t.city,
    t.format,
    t.ruleset,
    t.playerCount,
    t.origin,
    t.sourceUrl,
    JSON.stringify(t.winner ?? []),
    t.top ? JSON.stringify(t.top) : null,
    nowIso(),
  );
}

// ------------------------------------------------------------------ Cruce con el inventario

interface PartIndex {
  find(slot: Slot, p: MetaPart): { id: number; name: string; owned: number; free: number; imageId: number | null; imageUrl: string | null } | null;
}

/** Índice de piezas del catálogo por nombre normalizado, nombre Hasbro y alias. */
export function buildPartIndex(db: Db): PartIndex {
  const rows = db.all<any>(
    `SELECT p.id, p.kind, p.name, p.western_name, p.aliases, p.image_id, p.image_url,
       (SELECT COUNT(*) FROM physical_pieces pp WHERE pp.part_id = p.id AND pp.status IN ('owned','damaged')) owned,
       (SELECT COUNT(*) FROM physical_pieces pp WHERE pp.part_id = p.id AND pp.status IN ('owned','damaged')
          AND NOT EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = pp.id)
          AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.piece_id = pp.id)) free
     FROM catalog_parts p`,
  );
  const map = new Map<string, any>();
  const put = (kind: string, name: string | null | undefined, row: any, strong: boolean) => {
    if (!name) return;
    const k = `${kind}|${searchNorm(name)}`;
    if (strong || !map.has(k)) map.set(k, row);
  };
  for (const r of rows) {
    put(r.kind, r.name, r, true);
    put(r.kind, r.western_name, r, false);
    for (const a of String(r.aliases ?? '').split('|')) put(r.kind, a, r, false);
  }
  // Las piezas de la Custom Line a veces se publican con otra ranura (p. ej. blade/metal blade).
  const fallbacks: Partial<Record<Slot, Slot[]>> = { metal_blade: ['main_blade', 'blade'], main_blade: ['metal_blade', 'blade'], ratchet_blade: ['blade'], blade: ['ratchet_blade'] };
  return {
    find(slot, p) {
      for (const kind of [slot, ...(fallbacks[slot] ?? [])]) {
        for (const n of [p.name, p.nameHasbro]) {
          const r = n ? map.get(`${kind}|${searchNorm(n)}`) : null;
          if (r) return { id: r.id, name: r.name, owned: Number(r.owned), free: Number(r.free), imageId: r.image_id, imageUrl: r.image_url };
        }
      }
      return null;
    },
  };
}

export type Availability = 'ready' | 'owned' | 'missing';

export interface ResolvedPart extends MetaPart {
  slotLabel: string;
  partId: number | null;
  catalogName: string | null;
  owned: number;
  free: number;
  imageId: number | null;
  imageUrl: string | null;
}

export function resolveParts(index: PartIndex, parts: MetaPart[]): { parts: ResolvedPart[]; availability: Availability; missing: string[] } {
  const resolved = parts.map((p) => {
    const m = index.find(p.slot, p);
    return { ...p, slotLabel: KIND_LABEL[p.slot], partId: m?.id ?? null, catalogName: m?.name ?? null, owned: m?.owned ?? 0, free: m?.free ?? 0, imageId: m?.imageId ?? null, imageUrl: m?.imageUrl ?? null };
  });
  const missing = resolved.filter((p) => p.owned === 0).map((p) => p.name);
  const availability: Availability = missing.length ? 'missing' : resolved.every((p) => p.free > 0) ? 'ready' : 'owned';
  return { parts: resolved, availability, missing };
}

// ------------------------------------------------------------------ Consultas

export function snapshotId(db: Db, period: MetaPeriod): number | null {
  return db.get<any>('SELECT id FROM meta_snapshots WHERE period = ? AND source = ?', period, SOURCE)?.id ?? null;
}

export function metaStatus(db: Db) {
  const snaps = db.all<any>('SELECT period, fetched_at, scope_json FROM meta_snapshots WHERE source = ?', SOURCE);
  return {
    source: BEYWATCH_SOURCE,
    periods: snaps.map((s) => ({ period: s.period as MetaPeriod, fetchedAt: s.fetched_at as string, scope: parseJson<any>(s.scope_json, null) })),
    lastUpdate: snaps.map((s) => s.fetched_at).sort().pop() ?? null,
    tournaments: Number(db.get<any>('SELECT COUNT(*) n FROM meta_tournaments')!.n),
  };
}

export interface ComboFilter {
  period?: MetaPeriod;
  search?: string;
  tier?: string;
  type?: string;
  availability?: Availability | 'buildable';
  minTopCuts?: number;
  sort?: 'rank' | 'topCuts' | 'firstRate' | 'usage';
  limit?: number;
}

export function metaCombos(db: Db, f: ComboFilter = {}) {
  const sid = snapshotId(db, f.period ?? '90d');
  if (!sid) return [];
  const index = buildPartIndex(db);
  let rows = db.all<any>('SELECT * FROM meta_combos WHERE snapshot_id = ? ORDER BY rank', sid).map((r) => {
    const parts = parseJson<MetaPart[]>(r.parts_json, []);
    const res = resolveParts(index, parts);
    return {
      key: r.combo_key as string,
      rank: r.rank as number,
      displayName: r.display_name as string,
      bladeType: r.blade_type as string | null,
      topCuts: r.top_cuts as number,
      wins: r.wins as number,
      firstRate: r.first_rate as number | null,
      winShare: r.win_share as number | null,
      usage: r.usage as number | null,
      tier: r.tier as string | null,
      ...res,
    };
  });
  if (f.search) {
    const n = searchNorm(f.search);
    rows = rows.filter((r) => searchNorm(r.displayName).includes(n) || r.parts.some((p) => searchNorm(p.name).includes(n) || (p.nameHasbro && searchNorm(p.nameHasbro).includes(n)) || (p.shortName && searchNorm(p.shortName) === n)));
  }
  if (f.tier) rows = rows.filter((r) => r.tier === f.tier);
  if (f.type) rows = rows.filter((r) => r.bladeType === f.type);
  if (f.minTopCuts) rows = rows.filter((r) => r.topCuts >= f.minTopCuts!);
  if (f.availability === 'buildable') rows = rows.filter((r) => r.availability !== 'missing');
  else if (f.availability) rows = rows.filter((r) => r.availability === f.availability);
  const sorters: Record<string, (a: any, b: any) => number> = {
    rank: (a, b) => a.rank - b.rank,
    topCuts: (a, b) => b.topCuts - a.topCuts,
    firstRate: (a, b) => (b.firstRate ?? 0) - (a.firstRate ?? 0) || b.topCuts - a.topCuts,
    usage: (a, b) => (b.usage ?? 0) - (a.usage ?? 0),
  };
  rows.sort(sorters[f.sort ?? 'rank']);
  return rows.slice(0, f.limit ?? 400);
}
export type MetaCombo = ReturnType<typeof metaCombos>[number];

export function metaBlades(db: Db, period: MetaPeriod = '90d') {
  const sid = snapshotId(db, period);
  if (!sid) return [];
  const index = buildPartIndex(db);
  return db.all<any>('SELECT * FROM meta_blades WHERE snapshot_id = ? ORDER BY rank', sid).map((r) => {
    const slot: Slot = r.integrated === 'ratchet' ? 'ratchet_blade' : 'blade';
    const own = index.find(slot, { slot, name: r.name, nameHasbro: r.name_hasbro, shortName: null, type: r.blade_type });
    const best = parseJson<any>(r.best_combo_json, null);
    return {
      key: r.blade_key as string,
      rank: r.rank as number,
      name: r.name as string,
      nameHasbro: r.name_hasbro as string | null,
      type: r.blade_type as string | null,
      line: r.line as string | null,
      topCuts: r.top_cuts as number,
      wins: r.wins as number,
      firstRate: r.first_rate as number | null,
      winShare: r.win_share as number | null,
      usage: r.usage as number | null,
      tier: r.tier as string | null,
      partId: own?.id ?? null,
      owned: own?.owned ?? 0,
      imageId: own?.imageId ?? null,
      imageUrl: own?.imageUrl ?? null,
      bestCombo: best ? { displayName: best.displayName as string, ...resolveParts(index, best.parts ?? []) } : null,
    };
  });
}

export function metaTournaments(db: Db, f: { search?: string; region?: string; limit?: number } = {}) {
  const where: string[] = [];
  const params: any[] = [];
  if (f.search) {
    where.push('(name LIKE ? OR country LIKE ? OR city LIKE ? OR winner_json LIKE ?)');
    const s = `%${f.search}%`;
    params.push(s, s, s, s);
  }
  if (f.region) where.push('region = ?'), params.push(f.region);
  const index = buildPartIndex(db);
  return db
    .all<any>(`SELECT * FROM meta_tournaments ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY date DESC, name LIMIT ?`, ...params, f.limit ?? 200)
    .map((r) => mapTournamentRow(index, r));
}

function mapTournamentRow(index: PartIndex, r: any) {
  const resolveDeck = (deck: { displayName: string; parts: MetaPart[] }[]) => deck.map((c) => ({ displayName: c.displayName, ...resolveParts(index, c.parts) }));
  const top = parseJson<any[] | null>(r.top_json, null);
  return {
    id: r.id as string,
    name: r.name as string,
    date: r.date as string | null,
    region: r.region as string | null,
    country: r.country as string | null,
    city: r.city as string | null,
    format: r.format as string | null,
    ruleset: r.ruleset as string | null,
    playerCount: r.player_count as number | null,
    origin: r.origin as string | null,
    sourceUrl: r.source_url as string | null,
    winner: resolveDeck(parseJson(r.winner_json, [])),
    top: top ? top.map((e) => ({ placement: e.placement as number, player: e.player as string | null, combos: resolveDeck(e.combos ?? []) })) : null,
  };
}

/** Detalle con top 3. Se descarga una vez y queda guardado para uso sin conexión. */
export async function metaTournament(db: Db, fetch: FetchLike, id: string) {
  const row = db.get<any>('SELECT * FROM meta_tournaments WHERE id = ?', id);
  if (!row) throw new VaultError('not_found', tc("Torneo no encontrado"));
  if (!row.top_json) {
    try {
      const d = await fetchTournamentDetail({ fetch, delayMs: 0 }, id);
      upsertTournament(db, { ...d, winner: d.winner.length ? d.winner : parseJson(row.winner_json, []) });
    } catch (e) {
      const fresh = mapTournamentRow(buildPartIndex(db), row);
      return { ...fresh, detailError: `No se pudo descargar el top 3 (${(e as Error).message}). Se muestra el mazo ganador guardado.` };
    }
  }
  return { ...mapTournamentRow(buildPartIndex(db), db.get<any>('SELECT * FROM meta_tournaments WHERE id = ?', id)), detailError: null as string | null };
}

let running = false;
export const isMetaRunning = () => running;

export async function updateMeta(db: Db, fetch: FetchLike, progress?: (m: string) => void) {
  if (running) throw new VaultError('busy', tc("Ya se están actualizando los datos competitivos"));
  running = true;
  try {
    const res = await fetchMeta({ fetch, delayMs: 700, progress });
    storeMeta(db, res);
    return { periods: res.periods.length, combos: res.periods.reduce((n, p) => n + p.combos.length, 0), tournaments: res.tournaments.length, failures: res.failures };
  } catch (e) {
    throw new VaultError('meta_failed', tc("No se pudieron obtener los datos competitivos: {0}. Los datos guardados siguen disponibles.", (e as Error).message));
  } finally {
    running = false;
  }
}

const STRATEGY_BY_TYPE: Record<string, string> = { attack: 'attack', defense: 'defense', stamina: 'stamina', balance: 'balance' };

/** Crea una build teórica a partir de una combinación competitiva. */
export function buildFromCombo(db: Db, period: MetaPeriod, key: string): number {
  const sid = snapshotId(db, period);
  const r = sid ? db.get<any>('SELECT * FROM meta_combos WHERE snapshot_id = ? AND combo_key = ?', sid, key) : null;
  if (!r) throw new VaultError('not_found', tc("Combinación no encontrada"));
  const parts = parseJson<MetaPart[]>(r.parts_json, []);
  const index = buildPartIndex(db);
  return db.tx(() => {
    const components: Partial<Record<Slot, { partId: number }>> = {};
    for (const p of parts) components[p.slot] = { partId: index.find(p.slot, p)?.id ?? ensurePart(db, p.slot, p.name) };
    const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v * 100)}%`);
    return createBuild(db, {
      name: r.display_name,
      strategy: STRATEGY_BY_TYPE[r.blade_type ?? ''] ?? 'balance',
      mode: 'theoretical',
      description: tc('Combinación competitiva (tier {0}): {1} top cuts, {2} victorias, {3} de primeros puestos.', r.tier ?? '—', r.top_cuts, r.wins, pct(r.first_rate)),
      notes: tc('Fuente: {0} — {1}', tc(BEYWATCH_SOURCE.name), BEYWATCH_SOURCE.url),
      components,
    });
  });
}

/** Carga los datos incluidos con la aplicación si todavía no hay ninguno. */
export function importMetaSeed(db: Db, seed: MetaFetchResult & { generatedAt?: string }) {
  if (db.get('SELECT 1 FROM meta_snapshots LIMIT 1')) return false;
  storeMeta(db, seed, seed.generatedAt ?? nowIso());
  return true;
}
