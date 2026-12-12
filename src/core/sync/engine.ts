/**
 * Motor de actualización del catálogo.
 *
 * Flujo: comprobar conexión -> consultar fuentes (cada una aislada: si falla, las demás siguen)
 * -> comparar con el catálogo local -> dejar los cambios en "staging" para revisión ->
 * el usuario acepta/rechaza -> copia de seguridad automática -> aplicar en una transacción.
 *
 * Nunca se elimina nada, nunca se toca la colección personal y los elementos editados por el
 * usuario se marcan como "conflicto" para que decida él.
 */
import type { Db } from '../db';
import { nowIso } from '../db';
import { VaultError, hashJson, parseJson } from '../util';
import { applyRecord, diffRecord, type AnyRecord, type Entity } from '../catalog/apply';
import type { CatalogFile, SourceResult } from '../catalog/records';
import { logEvent } from '../services/history';
import { setSetting } from '../services/misc';
import { checkOnline, type FetchLike, type SourceContext } from './http';
import { WIKI_BASE, WIKI_SOURCE, fetchWiki } from './fandom';
import { TT_LINEUP, TT_SOURCE, fetchTakaraTomy } from './takaratomy';

import { tc } from '../i18n';

export interface SourceDef {
  key: string;
  name: string;
  url: string;
  kind: 'api' | 'html';
  license: string;
  description: string;
  probe: string;
  fetch: (ctx: SourceContext) => Promise<SourceResult>;
}

export const BUILTIN_SOURCES: SourceDef[] = [
  { ...WIKI_SOURCE, probe: WIKI_BASE + '/api.php', fetch: fetchWiki },
  { ...TT_SOURCE, probe: TT_LINEUP, fetch: fetchTakaraTomy },
];

export function ensureSources(db: Db) {
  const rows = [
    ...BUILTIN_SOURCES.map((s) => ({ key: s.key, name: s.name, url: s.url, kind: s.kind, description: s.description, license: s.license })),
    { key: 'manual', name: 'Entrada manual', url: null, kind: 'manual', description: 'Productos y piezas añadidos o editados por el usuario.', license: null },
    { key: 'seed', name: 'Catálogo inicial incluido', url: null, kind: 'seed', description: 'Instantánea del catálogo incluida con la aplicación (generada desde las fuentes públicas).', license: null },
  ];
  for (const r of rows) {
    db.run(
      `INSERT INTO catalog_sources(key, name, url, kind, description, license) VALUES (?,?,?,?,?,?)
       ON CONFLICT(key) DO UPDATE SET name = excluded.name, url = excluded.url, kind = excluded.kind, description = excluded.description, license = excluded.license`,
      r.key,
      r.name,
      r.url,
      r.kind,
      r.description,
      r.license,
    );
  }
}

function sourceId(db: Db, key: string): number | null {
  return db.get<any>('SELECT id FROM catalog_sources WHERE key = ?', key)?.id ?? null;
}

export interface SourceRunSummary {
  key: string;
  name: string;
  status: 'ok' | 'failed' | 'skipped';
  error?: string;
  counts?: { parts: number; beyblades: number; products: number };
  failures: { ref: string; error: string }[];
  notes?: string[];
  durationMs: number;
}

export interface SyncSummary {
  syncId: number;
  status: 'success' | 'partial' | 'failed' | 'offline';
  online: boolean;
  sources: SourceRunSummary[];
  staged: { new: number; modified: number; conflict: number; incomplete: number; unchanged: number; previouslyRejected: number };
}

const ENTITIES: [Entity, keyof SourceResult][] = [
  ['part', 'parts'],
  ['beyblade', 'beyblades'],
  ['product', 'products'],
];

/** Compara un resultado con el catálogo local y lo deja pendiente de revisión. */
export function stageResult(db: Db, syncId: number, sourceKey: string, res: SourceResult) {
  const out = { new: 0, modified: 0, conflict: 0, incomplete: 0, unchanged: 0, previouslyRejected: 0 };
  db.tx(() => {
    for (const [entity, key] of ENTITIES) {
      for (const rec of res[key] as AnyRecord[]) {
        const diff = diffRecord(db, entity, rec);
        if (diff.localId && diff.changes.length === 0) {
          out.unchanged++;
          continue;
        }
        const hash = hashJson(rec);
        if (db.get('SELECT 1 FROM catalog_rejections WHERE source_key = ? AND uid = ? AND payload_hash = ?', sourceKey, rec.uid, hash)) {
          out.previouslyRejected++;
          continue;
        }
        const changeType = !diff.localId ? 'new' : diff.userModified ? 'conflict' : 'modified';
        // Un cambio idéntico ya pendiente no se duplica.
        const same = db.get<any>(`SELECT id FROM catalog_sync_staging WHERE source_key = ? AND uid = ? AND payload_hash = ? AND decision = 'pending'`, sourceKey, rec.uid, hash);
        if (same) {
          db.run('UPDATE catalog_sync_staging SET sync_id = ?, change_type = ?, diff_json = ? WHERE id = ?', syncId, changeType, JSON.stringify(diff), same.id);
        } else {
          db.run(`UPDATE catalog_sync_staging SET decision = 'superseded', decided_at = ? WHERE source_key = ? AND uid = ? AND decision = 'pending'`, nowIso(), sourceKey, rec.uid);
          db.run(
            `INSERT INTO catalog_sync_staging(sync_id, source_key, entity, uid, title, change_type, incomplete, payload_json, diff_json, payload_hash) VALUES (?,?,?,?,?,?,?,?,?,?)`,
            syncId,
            sourceKey,
            entity,
            rec.uid,
            rec.name,
            changeType,
            rec.incomplete ? 1 : 0,
            JSON.stringify(rec),
            JSON.stringify(diff),
            hash,
          );
        }
        out[changeType]++;
        if (rec.incomplete && changeType === 'new') out.incomplete++;
      }
    }
  });
  return out;
}

const jpKey = (s: string | null | undefined) => (s ?? '').normalize('NFKC').replace(/[\s・･]/g, '').toLowerCase();

/**
 * Productos del listado oficial sin contenido conocido (p. ej. "BX-05 ウィザードアロー4-80B", un Booster
 * que el wiki no registra como producto propio): si su nombre japonés oficial coincide EXACTAMENTE con el
 * de un único Beyblade del catálogo, ese Beyblade es su contenido. Si no hay coincidencia exacta y única,
 * el producto se deja como está (pendiente de verificar): nunca se adivina.
 */
export function fillContentsByJpName(db: Db, res: SourceResult, earlier: SourceResult[]) {
  const index = new Map<string, Set<string>>();
  const add = (jp: string | null | undefined, uid: string) => {
    const k = jpKey(jp);
    if (!k) return;
    if (!index.has(k)) index.set(k, new Set());
    index.get(k)!.add(uid);
  };
  for (const r of db.all<any>('SELECT uid, jp_name FROM catalog_beyblades')) add(r.jp_name, r.uid);
  for (const e of earlier) for (const b of e.beyblades) add(b.jpName, b.uid);
  // Si otra fuente (el wiki) ya describe ese producto con contenido, manda esa fuente.
  const described = new Set<string>();
  for (const e of earlier) for (const p of e.products) if (p.contents?.length) described.add(p.uid);
  for (const r of db.all<any>('SELECT p.uid FROM catalog_products p WHERE EXISTS (SELECT 1 FROM product_components c WHERE c.product_id = p.id)')) described.add(r.uid);
  let filled = 0;
  for (const p of res.products) {
    if (p.brand !== 'takara_tomy' || p.contents?.length || !p.jpName || described.has(p.uid)) continue;
    const hits = index.get(jpKey(p.jpName));
    if (!hits || hits.size !== 1) continue;
    p.contents = [{ beyblade: [...hits][0], quantity: 1, variant: null, random: false }];
    p.incomplete = false;
    filled++;
  }
  if (filled) (res.notes ??= []).push(`${filled} producto(s) oficiales enlazados con su Beyblade por nombre japonés exacto`);
  return filled;
}

/** Guarda las equivalencias de piezas renombradas (es un hecho del wiki, no un dato a revisar). */
export function recordPartMerges(db: Db, merges: { from: string; to: string }[] | undefined) {
  for (const m of merges ?? []) if (m.from !== m.to) db.run('INSERT OR REPLACE INTO part_merges(from_uid, to_uid) VALUES (?, ?)', m.from, m.to);
}

/**
 * Pasa a la pieza correcta las piezas físicas y builds que apuntaban a una copia duplicada por un
 * renombrado del wiki. Los montajes ORIGINALES no se tocan (son inmutables): conservan lo registrado.
 */
export function applyPartMerges(db: Db): number {
  let moved = 0;
  for (const m of db.all<any>('SELECT from_uid, to_uid FROM part_merges')) {
    const from = db.get<any>('SELECT id, name, kind FROM catalog_parts WHERE uid = ?', m.from_uid);
    const to = db.get<any>('SELECT id, name, kind FROM catalog_parts WHERE uid = ?', m.to_uid);
    if (!from || !to || from.id === to.id || from.kind !== to.kind) continue;
    const pieces = db.all<any>('SELECT id, code FROM physical_pieces WHERE part_id = ?', from.id);
    const builds = Number(db.get<any>('SELECT COUNT(*) n FROM build_components WHERE part_id = ?', from.id)?.n ?? 0);
    if (!pieces.length && !builds) continue;
    db.run('UPDATE physical_pieces SET part_id = ? WHERE part_id = ?', to.id, from.id);
    db.run('UPDATE build_components SET part_id = ? WHERE part_id = ?', to.id, from.id);
    moved += pieces.length;
    logEvent(db, {
      action: 'catalog_merge',
      entityType: 'part',
      entityId: to.id,
      summary: tc('Catálogo: «{0}» y «{1}» son la misma pieza (renombrada en el wiki). {2} pieza(s) física(s) y {3} build(s) pasan a «{1}».', from.name, to.name, pieces.length, builds),
      pieces: pieces.map((p) => p.code),
      before: { partId: from.id, uid: m.from_uid },
      after: { partId: to.id, uid: m.to_uid },
    });
  }
  return moved;
}

/** ¿Son la misma pieza (iguales o unidas por un renombrado del wiki)? */
export function samePart(db: Db, a: number, b: number): boolean {
  if (a === b) return true;
  return !!db.get(
    `SELECT 1 FROM part_merges m JOIN catalog_parts f ON f.uid = m.from_uid JOIN catalog_parts t ON t.uid = m.to_uid
     WHERE (f.id = ? AND t.id = ?) OR (f.id = ? AND t.id = ?)`,
    a, b, b, a,
  );
}

let running = false;
export const isSyncRunning = () => running;

export async function runSync(
  db: Db,
  opts: { trigger: string; fetch: FetchLike; sources?: SourceDef[]; delayMs?: number; progress?: (m: string) => void; signal?: AbortSignal },
): Promise<SyncSummary> {
  if (running) throw new VaultError('busy', tc("Ya hay una actualización del catálogo en curso"));
  running = true;
  const syncId = db.insert('INSERT INTO catalog_sync_history(trigger, status) VALUES (?, ?)', opts.trigger, 'running');
  const staged = { new: 0, modified: 0, conflict: 0, incomplete: 0, unchanged: 0, previouslyRejected: 0 };
  const sources: SourceRunSummary[] = [];
  let status: SyncSummary['status'] = 'success';
  let online = false;
  try {
    const defs = (opts.sources ?? BUILTIN_SOURCES).filter((s) => db.get<any>('SELECT enabled FROM catalog_sources WHERE key = ?', s.key)?.enabled !== 0);
    opts.progress?.('Comprobando la conexión a Internet…');
    online = await checkOnline(opts.fetch, defs.map((d) => d.probe));
    if (!online) {
      status = 'offline';
      return { syncId, status, online, sources, staged };
    }
    const earlier: SourceResult[] = [];
    for (const def of defs) {
      const t0 = Date.now();
      try {
        const res = await def.fetch({ fetch: opts.fetch, delayMs: opts.delayMs ?? 250, progress: opts.progress, signal: opts.signal });
        opts.progress?.(`${def.name}: comparando con el catálogo local…`);
        fillContentsByJpName(db, res, earlier);
        recordPartMerges(db, res.merges);
        applyPartMerges(db);
        earlier.push(res);
        const s = stageResult(db, syncId, def.key, res);
        for (const k of Object.keys(staged) as (keyof typeof staged)[]) staged[k] += s[k];
        sources.push({
          key: def.key,
          name: def.name,
          status: 'ok',
          counts: { parts: res.parts.length, beyblades: res.beyblades.length, products: res.products.length },
          failures: res.failures.slice(0, 300),
          notes: res.notes,
          durationMs: Date.now() - t0,
        });
        db.run('UPDATE catalog_sources SET last_sync_at = ?, last_status = ?, last_error = ? WHERE key = ?', nowIso(), res.failures.length ? 'partial' : 'ok', res.failures.length ? `${res.failures.length} elemento(s) no consultados` : null, def.key);
      } catch (e) {
        const msg = (e as Error).message;
        sources.push({ key: def.key, name: def.name, status: 'failed', error: msg, failures: [], durationMs: Date.now() - t0 });
        db.run('UPDATE catalog_sources SET last_sync_at = ?, last_status = ?, last_error = ? WHERE key = ?', nowIso(), 'failed', msg, def.key);
      }
    }
    const failed = sources.filter((s) => s.status === 'failed').length;
    const itemFailures = sources.some((s) => s.failures.length);
    status = failed === sources.length && sources.length > 0 ? 'failed' : failed || itemFailures ? 'partial' : 'success';
    return { syncId, status, online, sources, staged };
  } catch (e) {
    status = 'failed';
    sources.push({ key: 'engine', name: 'Motor', status: 'failed', error: (e as Error).message, failures: [], durationMs: 0 });
    return { syncId, status, online, sources, staged };
  } finally {
    running = false;
    db.run(
      'UPDATE catalog_sync_history SET finished_at = ?, status = ?, summary_json = ?, error_text = ? WHERE id = ?',
      nowIso(),
      status,
      JSON.stringify({ sources, staged, online }),
      sources.filter((s) => s.error).map((s) => `${s.name}: ${s.error}`).join('\n') || null,
      syncId,
    );
    setSetting(db, 'lastCatalogSync', nowIso());
  }
}

// ------------------------------------------------------------------ Revisión

export function listStaging(db: Db, f: { decision?: string; changeType?: string; entity?: string; search?: string; syncId?: number } = {}) {
  const where: string[] = [];
  const params: any[] = [];
  where.push('s.decision = ?');
  params.push(f.decision ?? 'pending');
  if (f.changeType === 'incomplete') where.push('s.incomplete = 1');
  else if (f.changeType) where.push('s.change_type = ?'), params.push(f.changeType);
  if (f.entity) where.push('s.entity = ?'), params.push(f.entity);
  if (f.syncId) where.push('s.sync_id = ?'), params.push(f.syncId);
  if (f.search) where.push('(s.title LIKE ? OR s.uid LIKE ?)'), params.push(`%${f.search}%`, `%${f.search}%`);
  return db
    .all<any>(
      `SELECT s.*, cs.name source_name FROM catalog_sync_staging s LEFT JOIN catalog_sources cs ON cs.key = s.source_key
       WHERE ${where.join(' AND ')} ORDER BY CASE s.entity WHEN 'product' THEN 0 WHEN 'beyblade' THEN 1 ELSE 2 END, s.change_type, s.title LIMIT 3000`,
      ...params,
    )
    .map((r) => ({
      id: r.id as number,
      syncId: r.sync_id as number,
      sourceKey: r.source_key as string,
      sourceName: (r.source_name ?? r.source_key) as string,
      entity: r.entity as Entity,
      uid: r.uid as string,
      title: r.title as string,
      changeType: r.change_type as 'new' | 'modified' | 'conflict',
      incomplete: !!r.incomplete,
      payload: parseJson<any>(r.payload_json, {}),
      diff: parseJson<any>(r.diff_json, null),
      decision: r.decision as string,
    }));
}

export function stagingCounts(db: Db) {
  const rows = db.all<any>(`SELECT entity, change_type, incomplete, COUNT(*) n FROM catalog_sync_staging WHERE decision = 'pending' GROUP BY entity, change_type, incomplete`);
  const out = { total: 0, new: 0, modified: 0, conflict: 0, incomplete: 0, products: 0, beyblades: 0, parts: 0 };
  for (const r of rows) {
    const n = Number(r.n);
    out.total += n;
    out[r.change_type as 'new' | 'modified' | 'conflict'] += n;
    if (r.incomplete) out.incomplete += n;
    out[(r.entity + 's') as 'products' | 'beyblades' | 'parts'] += n;
  }
  return out;
}

/**
 * Acepta cambios pendientes. Incluye automáticamente las dependencias pendientes
 * (piezas de un Beyblade, Beyblades de un producto) para no dejar referencias rotas.
 */
export function acceptStaged(db: Db, ids: number[], beforeApply?: () => void): { applied: number; byEntity: Record<string, number> } {
  if (!ids.length) return { applied: 0, byEntity: {} };
  beforeApply?.();
  return db.tx(() => {
    const rows = new Map<number, any>();
    const byUid = new Map<string, any[]>();
    for (const r of db.all<any>(`SELECT * FROM catalog_sync_staging WHERE decision = 'pending'`)) {
      const k = `${r.entity}|${r.uid}`;
      if (!byUid.has(k)) byUid.set(k, []);
      byUid.get(k)!.push(r);
    }
    const queue = db.all<any>(`SELECT * FROM catalog_sync_staging WHERE decision = 'pending' AND id IN (${ids.map(() => '?').join(',')})`, ...ids);
    const addDeps = (row: any) => {
      if (rows.has(row.id)) return;
      rows.set(row.id, row);
      const payload = JSON.parse(row.payload_json);
      const deps: [string, string][] = [];
      if (row.entity === 'beyblade') for (const uid of Object.values(payload.parts ?? {})) deps.push(['part', uid as string]);
      if (row.entity === 'product')
        for (const c of payload.contents ?? []) {
          if (c.beyblade) deps.push(['beyblade', c.beyblade]);
          if (c.part) deps.push(['part', c.part]);
        }
      for (const [e, uid] of deps) {
        const exists = db.get(`SELECT 1 FROM ${e === 'part' ? 'catalog_parts' : 'catalog_beyblades'} WHERE uid = ?`, uid);
        if (exists) continue;
        for (const dep of byUid.get(`${e}|${uid}`) ?? []) addDeps(dep);
      }
    };
    for (const r of queue) addDeps(r);
    const order: Record<string, number> = { part: 0, beyblade: 1, product: 2 };
    const sorted = [...rows.values()].sort((a, b) => order[a.entity] - order[b.entity] || a.id - b.id);
    const byEntity: Record<string, number> = {};
    for (const r of sorted) {
      applyRecord(db, r.entity, JSON.parse(r.payload_json), sourceId(db, r.source_key));
      db.run(`UPDATE catalog_sync_staging SET decision = 'accepted', decided_at = ? WHERE id = ?`, nowIso(), r.id);
      byEntity[r.entity] = (byEntity[r.entity] ?? 0) + 1;
    }
    logEvent(db, {
      action: 'catalog_updated',
      entityType: 'catalog',
      summary: tc("Catálogo actualizado: {0} producto(s), {1} Beyblade(s) y {2} pieza(s) incorporados o actualizados", byEntity.product ?? 0, byEntity.beyblade ?? 0, byEntity.part ?? 0),
    });
    return { applied: sorted.length, byEntity };
  });
}

export function rejectStaged(db: Db, ids: number[]) {
  db.tx(() => {
    for (const id of ids) {
      const r = db.get<any>(`SELECT * FROM catalog_sync_staging WHERE id = ? AND decision = 'pending'`, id);
      if (!r) continue;
      db.run(`UPDATE catalog_sync_staging SET decision = 'rejected', decided_at = ? WHERE id = ?`, nowIso(), id);
      db.run('INSERT OR IGNORE INTO catalog_rejections(source_key, uid, payload_hash) VALUES (?,?,?)', r.source_key, r.uid, r.payload_hash);
    }
  });
}

export function syncHistory(db: Db, limit = 30) {
  return db.all<any>('SELECT * FROM catalog_sync_history ORDER BY id DESC LIMIT ?', limit).map((r) => ({
    id: r.id as number,
    startedAt: r.started_at as string,
    finishedAt: r.finished_at as string | null,
    trigger: r.trigger as string,
    status: r.status as string,
    summary: parseJson<any>(r.summary_json, null),
    error: r.error_text as string | null,
  }));
}

// ------------------------------------------------------------------ Importación de archivos y semilla

export function importCatalog(db: Db, file: CatalogFile, sourceName: string, mode: 'review' | 'apply', beforeApply?: () => void) {
  const key = `file:${sourceName}`.slice(0, 120);
  db.run(
    `INSERT INTO catalog_sources(key, name, kind, description) VALUES (?,?,?,?) ON CONFLICT(key) DO NOTHING`,
    key,
    `Archivo: ${sourceName}`,
    'file',
    file.source?.name ? `Importado desde ${file.source.name}` : 'Catálogo importado desde archivo',
  );
  const syncId = db.insert('INSERT INTO catalog_sync_history(trigger, status) VALUES (?,?)', 'import', 'running');
  const res: SourceResult = { parts: file.parts ?? [], beyblades: file.beyblades ?? [], products: file.products ?? [], failures: [] };
  const staged = stageResult(db, syncId, key, res);
  let applied = 0;
  if (mode === 'apply') {
    const ids = db.all<any>(`SELECT id FROM catalog_sync_staging WHERE sync_id = ? AND decision = 'pending'`, syncId).map((r) => r.id);
    applied = acceptStaged(db, ids, beforeApply).applied;
  }
  db.run(
    'UPDATE catalog_sync_history SET finished_at = ?, status = ?, summary_json = ? WHERE id = ?',
    nowIso(),
    'success',
    JSON.stringify({ sources: [{ key, name: `Archivo: ${sourceName}`, status: 'ok', failures: [], counts: { parts: res.parts.length, beyblades: res.beyblades.length, products: res.products.length } }], staged }),
    syncId,
  );
  logEvent(db, { action: 'catalog_imported', summary: tc("Catálogo importado desde {0}: {1} nuevo(s), {2} modificado(s){3}", sourceName, staged.new, staged.modified + staged.conflict, mode === 'apply' ? tc(", aplicados ") + applied : tc(", pendientes de revisión")) });
  return { syncId, staged, applied };
}

/** Importa la instantánea incluida con la aplicación (sólo añade/actualiza, nunca borra). */
export function importSeed(db: Db, file: CatalogFile): { parts: number; beyblades: number; products: number } {
  const sid = sourceId(db, 'seed');
  return db.tx(() => {
    const out = { parts: 0, beyblades: 0, products: 0 };
    recordPartMerges(db, file.mergedParts);
    for (const p of file.parts ?? []) {
      const d = diffRecord(db, 'part', p);
      if (d.localId && d.userModified) continue;
      applyRecord(db, 'part', p, sid);
      out.parts++;
    }
    for (const b of file.beyblades ?? []) {
      const d = diffRecord(db, 'beyblade', b);
      if (d.localId && d.userModified) continue;
      applyRecord(db, 'beyblade', b, sid);
      out.beyblades++;
    }
    for (const p of file.products ?? []) {
      const d = diffRecord(db, 'product', p);
      if (d.localId && d.userModified) continue;
      applyRecord(db, 'product', p, sid);
      out.products++;
    }
    applyPartMerges(db);
    db.insert(
      `INSERT INTO catalog_sync_history(trigger, status, finished_at, summary_json) VALUES ('seed','applied',?,?)`,
      nowIso(),
      JSON.stringify({ seed: file.generatedAt, ...out }),
    );
    return out;
  });
}

// ------------------------------------------------------------------ Imágenes del catálogo

export async function downloadCatalogImages(
  db: Db,
  fetchBytes: (url: string) => Promise<{ mime: string; data: Uint8Array } | null>,
  opts: { limit?: number; progress?: (m: string) => void; delayMs?: number } = {},
) {
  const targets = [
    ...db.all<any>(`SELECT 'catalog_parts' t, id, image_url FROM catalog_parts WHERE image_url IS NOT NULL AND image_id IS NULL`),
    ...db.all<any>(`SELECT 'catalog_beyblades' t, id, image_url FROM catalog_beyblades WHERE image_url IS NOT NULL AND image_id IS NULL`),
    ...db.all<any>(`SELECT 'catalog_products' t, id, image_url FROM catalog_products WHERE image_url IS NOT NULL AND image_id IS NULL`),
  ].slice(0, opts.limit ?? 2000);
  let ok = 0;
  let failed = 0;
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    opts.progress?.(`Descargando imágenes ${i + 1}/${targets.length}…`);
    try {
      let imageId = db.get<any>('SELECT id FROM images WHERE remote_url = ?', t.image_url)?.id;
      if (!imageId) {
        const bytes = await fetchBytes(t.image_url);
        if (!bytes) {
          failed++;
          continue;
        }
        imageId = db.insert('INSERT INTO images(mime, data, byte_size, remote_url) VALUES (?,?,?,?)', bytes.mime, bytes.data, bytes.data.byteLength, t.image_url);
        if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
      }
      db.run(`UPDATE ${t.t} SET image_id = ? WHERE id = ?`, imageId, t.id);
      ok++;
    } catch {
      failed++;
    }
  }
  return { total: targets.length, ok, failed };
}
