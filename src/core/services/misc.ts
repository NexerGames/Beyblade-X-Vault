/** Búsqueda global, dashboard, estadísticas, ajustes, etiquetas e imágenes. */
import type { Db } from '../db';
import { nowIso } from '../db';
import { assert, cleanStr } from '../util';
import { listParts, listCatalogBeyblades, listProducts, normLike, catalogCounts } from './catalog';
import { listPieces } from './inventory';
import { listBeyblades, listPacks } from './collection';
import { listBuilds, sharedPartWarnings } from './builds';
import { listHistory } from './history';

import { tc } from '../i18n';

// ------------------------------------------------------------------ Ajustes

export const DEFAULT_SETTINGS: Record<string, string> = {
  theme: 'dark',
  autoUpdate: 'manual', // manual | startup | weekly | monthly
  backupDir: '',
  autoBackup: 'daily', // off | startup | daily | weekly
  backupKeep: '20',
  currency: 'EUR',
  collectionView: 'grid',
  lastAutoBackup: '',
  lastCatalogSync: '',
  seedImported: '',
  showOnboarding: '1',
  language: '',
  uiScale: '100',
  animations: 'on',
  checkUpdates: 'on',
};

export function getSettings(db: Db): Record<string, string> {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.all<any>('SELECT key, value FROM settings')) out[r.key] = r.value ?? '';
  return out;
}

export function setSetting(db: Db, key: string, value: string) {
  db.run('INSERT INTO settings(key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, value);
}

export function setSettings(db: Db, values: Record<string, string>) {
  db.tx(() => {
    for (const [k, v] of Object.entries(values)) setSetting(db, k, String(v ?? ''));
  });
}

// ------------------------------------------------------------------ Búsqueda global

export function globalSearch(db: Db, q: string) {
  const query = q.trim();
  if (query.length < 1) return { query, parts: [], pieces: [], beyblades: [], packs: [], builds: [], products: [], catalogBeyblades: [] };
  const parts = listParts(db, { search: query, limit: 40 });
  const partIds = parts.map((p) => p.id);
  const pieces = listPieces(db, { search: query, includeGone: true }).slice(0, 200);
  const beySet = new Map<number, any>();
  for (const b of listBeyblades(db, { search: query })) beySet.set(b.id, b);
  for (const pid of partIds.slice(0, 10)) for (const b of listBeyblades(db, { partId: pid })) beySet.set(b.id, b);
  const buildSet = new Map<number, any>();
  for (const b of listBuilds(db, { search: query })) buildSet.set(b.id, b);
  for (const pid of partIds.slice(0, 10)) for (const b of listBuilds(db, { partId: pid })) buildSet.set(b.id, b);
  const products = listProducts(db, { search: query, limit: 40 });
  const catalogBeyblades = listCatalogBeyblades(db, { search: query, limit: 40 });
  // Productos que incluyen alguna de las piezas encontradas
  if (partIds.length) {
    const extra = db.all<any>(
      `SELECT DISTINCT pc.product_id id FROM product_components pc JOIN catalog_beyblade_parts bp ON bp.beyblade_id = pc.beyblade_id
       WHERE bp.part_id IN (${partIds.slice(0, 10).map(() => '?').join(',')}) LIMIT 60`,
      ...partIds.slice(0, 10),
    );
    const have = new Set(products.map((p) => p.id));
    const all = extra.filter((e) => !have.has(e.id));
    if (all.length) {
      const more = listProducts(db, {}).filter((p) => all.some((a) => a.id === p.id));
      products.push(...more);
    }
  }
  return {
    query,
    parts,
    pieces,
    beyblades: [...beySet.values()],
    packs: listPacks(db, { search: query }),
    builds: [...buildSet.values()],
    products: products.slice(0, 80),
    catalogBeyblades,
  };
}

// ------------------------------------------------------------------ Dashboard

export function dashboard(db: Db) {
  const n = (sql: string, ...p: any[]) => Number(db.get<any>(sql, ...p)!.n ?? 0);
  const piecesActive = `FROM physical_pieces pp JOIN catalog_parts p ON p.id = pp.part_id WHERE pp.status IN ('owned','damaged')`;
  const counts = {
    packs: n(`SELECT COUNT(*) n FROM collection_packs WHERE status = 'in_collection'`),
    packsTotal: n(`SELECT COUNT(*) n FROM collection_packs`),
    beyblades: n(`SELECT COUNT(*) n FROM collection_beyblades WHERE status = 'active'`),
    blades: n(`SELECT COUNT(*) n ${piecesActive} AND p.kind IN ('blade','ratchet_blade','lock_chip','main_blade','over_blade','metal_blade','assist_blade')`),
    ratchets: n(`SELECT COUNT(*) n ${piecesActive} AND p.kind = 'ratchet'`),
    bits: n(`SELECT COUNT(*) n ${piecesActive} AND p.kind IN ('bit','ratchet_bit')`),
    pieces: n(`SELECT COUNT(*) n ${piecesActive}`),
    mounted: n(`SELECT COUNT(*) n FROM current_configurations`),
    reserved: n(`SELECT COUNT(*) n FROM reservations r WHERE NOT EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = r.piece_id)`),
    builds: n(`SELECT COUNT(*) n FROM builds`),
    favoriteBuilds: n(`SELECT COUNT(*) n FROM builds WHERE favorite = 1`),
    activeBuilds: n(`SELECT COUNT(*) n FROM builds WHERE mode = 'active'`),
  };
  const free = counts.pieces - counts.mounted - counts.reserved;
  const recentBeyblades = listBeyblades(db, { sort: 'date' }).slice(0, 6);
  const recentHistory = listHistory(db, { limit: 8 }).items;
  const settings = getSettings(db);
  const cat = catalogCounts(db);
  const pendingReview = n(`SELECT COUNT(*) n FROM catalog_sync_staging WHERE decision = 'pending'`);
  const lastSync = db.get<any>(`SELECT * FROM catalog_sync_history WHERE trigger <> 'seed' ORDER BY id DESC LIMIT 1`);
  const alerts: { level: 'info' | 'warning'; text: string; key?: string; args?: (string | number)[]; action?: string }[] = [];
  const A = (level: 'info' | 'warning', key: string, args: (string | number)[], action?: string) =>
    alerts.push({ level, key, args, action, text: key.replace(/\{(\d+)\}/g, (_m, i) => String(args[Number(i)])) });
  if (pendingReview) A('warning', '{0} cambio(s) del catálogo pendientes de revisar', [pendingReview], '/actualizaciones');
  if (!lastSync) A('info', 'El catálogo nunca se ha actualizado desde Internet en este equipo', [], '/actualizaciones');
  else {
    const days = (Date.now() - new Date(lastSync.started_at).getTime()) / 86400000;
    if (days > 30) A('info', 'Última actualización del catálogo hace {0} días', [Math.floor(days)], '/actualizaciones');
    if (lastSync.status === 'failed' || lastSync.status === 'partial') A('warning', 'La última actualización del catálogo tuvo errores', [], '/actualizaciones');
  }
  if (cat.pendingProducts) A('info', '{0} producto(s) del catálogo pendientes de verificar', [cat.pendingProducts], '/catalogo?verification=pending');
  const shortages = sharedPartWarnings(db).filter((s) => s.shortage);
  if (shortages.length) A('info', '{0} pieza(s) compartidas entre builds sin unidades suficientes', [shortages.length], '/builds');
  const lastBackup = db.get<any>('SELECT created_at FROM backups ORDER BY id DESC LIMIT 1');
  if (!lastBackup && counts.packsTotal > 0) A('warning', 'Aún no hay ninguna copia de seguridad', [], '/ajustes');
  return {
    counts: { ...counts, free: Math.max(0, free) },
    recentBeyblades,
    recentHistory,
    alerts,
    catalog: cat,
    lastSync: lastSync ? { startedAt: lastSync.started_at, status: lastSync.status } : null,
    lastBackup: lastBackup?.created_at ?? null,
    theme: settings.theme,
  };
}

export function statistics(db: Db) {
  const rows = (sql: string) => db.all<any>(sql);
  const byBrand = rows(`SELECT b.name label, COUNT(pk.id) value FROM brands b LEFT JOIN collection_packs pk ON pk.brand_id = b.id GROUP BY b.id HAVING value > 0`);
  const byType = rows(`SELECT product_type label, COUNT(*) value FROM collection_packs GROUP BY product_type ORDER BY value DESC`);
  const bySeries = rows(`SELECT COALESCE(series,'Sin serie') label, COUNT(*) value FROM collection_packs GROUP BY series ORDER BY value DESC`);
  const byKind = rows(`SELECT p.kind label, COUNT(*) value FROM physical_pieces pp JOIN catalog_parts p ON p.id = pp.part_id WHERE pp.status IN ('owned','damaged') GROUP BY p.kind`);
  const topParts = rows(
    `SELECT p.name label, p.kind, COUNT(*) value FROM physical_pieces pp JOIN catalog_parts p ON p.id = pp.part_id WHERE pp.status IN ('owned','damaged') GROUP BY p.id ORDER BY value DESC, p.name LIMIT 12`,
  );
  const buildParts = rows(`SELECT p.name label, p.kind, COUNT(*) value FROM build_components bc JOIN catalog_parts p ON p.id = bc.part_id GROUP BY p.id ORDER BY value DESC LIMIT 10`);
  const spend = rows(`SELECT currency, SUM(price_cents) total, COUNT(price_cents) n FROM collection_packs WHERE price_cents IS NOT NULL GROUP BY currency`);
  const value = rows(
    `SELECT currency, SUM(estimated_value_cents) total, COUNT(estimated_value_cents) n FROM collection_packs WHERE estimated_value_cents IS NOT NULL AND status = 'in_collection' GROUP BY currency`,
  );
  const byMonth = rows(
    `SELECT substr(COALESCE(purchase_date, created_at),1,7) label, COUNT(*) value, SUM(COALESCE(price_cents,0)) spend FROM collection_packs GROUP BY label ORDER BY label DESC LIMIT 12`,
  ).reverse();
  const stores = rows(`SELECT store label, COUNT(*) value, SUM(COALESCE(price_cents,0)) spend FROM collection_packs WHERE store IS NOT NULL GROUP BY store ORDER BY value DESC LIMIT 10`);
  const battles = db.get<any>(`SELECT COUNT(*) n, SUM(result='win') w, SUM(result='loss') l, SUM(result='draw') d FROM battle_results`);
  const pieceStates = rows(
    `SELECT CASE WHEN pp.status IN ('sold','lost') THEN pp.status WHEN EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = pp.id) THEN 'mounted'
       WHEN EXISTS (SELECT 1 FROM reservations r WHERE r.piece_id = pp.id) THEN 'reserved' WHEN pp.status = 'damaged' THEN 'damaged' ELSE 'free' END label, COUNT(*) value
     FROM physical_pieces pp GROUP BY label`,
  );
  return { byBrand, byType, bySeries, byKind, topParts, buildParts, spend, value, byMonth, stores, battles, pieceStates };
}

// ------------------------------------------------------------------ Etiquetas

export function listTags(db: Db) {
  return db.all<any>(`SELECT t.*, (SELECT COUNT(*) FROM entity_tags et WHERE et.tag_id = t.id) uses FROM tags t ORDER BY t.name`);
}

export function setEntityTags(db: Db, entityType: 'pack' | 'beyblade' | 'piece' | 'build', entityId: number, names: string[]) {
  db.tx(() => {
    db.run('DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?', entityType, entityId);
    for (const raw of names) {
      const name = cleanStr(raw);
      if (!name) continue;
      let t = db.get<any>('SELECT id FROM tags WHERE name = ? COLLATE NOCASE', name);
      if (!t) t = { id: db.insert('INSERT INTO tags(name) VALUES (?)', name) };
      db.run('INSERT OR IGNORE INTO entity_tags(tag_id, entity_type, entity_id) VALUES (?,?,?)', t.id, entityType, entityId);
    }
    db.run('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM entity_tags)');
  });
}

export function getEntityTags(db: Db, entityType: string, entityId: number): string[] {
  return db.all<any>('SELECT t.name FROM entity_tags et JOIN tags t ON t.id = et.tag_id WHERE et.entity_type = ? AND et.entity_id = ? ORDER BY t.name', entityType, entityId).map((r) => r.name);
}

// ------------------------------------------------------------------ Imágenes

export const IMAGE_OWNERS: Record<string, string> = {
  pack: 'collection_packs',
  beyblade: 'collection_beyblades',
  piece: 'physical_pieces',
  build: 'builds',
  part: 'catalog_parts',
  product: 'catalog_products',
  catalog_beyblade: 'catalog_beyblades',
};

export function saveImage(db: Db, img: { data: Uint8Array; mime: string; thumb?: Uint8Array | null; width?: number; height?: number; originalName?: string; remoteUrl?: string | null }): number {
  assert(img.data && img.data.byteLength > 0, 'invalid', tc("Imagen vacía"));
  assert(img.data.byteLength < 25 * 1024 * 1024, 'invalid', tc("La imagen es demasiado grande (máximo 25 MB)"));
  assert(/^image\/(png|jpeg|webp|gif)$/.test(img.mime), 'invalid', tc("Formato de imagen no soportado"));
  return db.insert(
    'INSERT INTO images(mime, data, thumb, width, height, byte_size, original_name, remote_url) VALUES (?,?,?,?,?,?,?,?)',
    img.mime,
    img.data,
    img.thumb ?? null,
    img.width ?? null,
    img.height ?? null,
    img.data.byteLength,
    cleanStr(img.originalName),
    img.remoteUrl ?? null,
  );
}

export function attachImage(db: Db, owner: string, ownerId: number, imageId: number | null) {
  const table = IMAGE_OWNERS[owner];
  assert(table, 'invalid', tc("Tipo de entidad no válido para imágenes"));
  db.tx(() => {
    const cur = db.get<any>(`SELECT image_id FROM ${table} WHERE id = ?`, ownerId);
    assert(cur, 'not_found', tc("Elemento no encontrado"));
    db.run(`UPDATE ${table} SET image_id = ?, updated_at = ? WHERE id = ?`, imageId, nowIso(), ownerId);
    if (cur.image_id && cur.image_id !== imageId) deleteImageIfOrphan(db, cur.image_id);
  });
}

export function deleteImageIfOrphan(db: Db, imageId: number) {
  const refs = Object.values(IMAGE_OWNERS).some((t) => db.get(`SELECT 1 FROM ${t} WHERE image_id = ?`, imageId));
  const remote = db.get<any>('SELECT remote_url FROM images WHERE id = ?', imageId);
  if (!refs && !remote?.remote_url) db.run('DELETE FROM images WHERE id = ?', imageId);
}

export function getImage(db: Db, id: number, thumb: boolean): { mime: string; data: Uint8Array } | null {
  const r = db.get<any>('SELECT mime, data, thumb FROM images WHERE id = ?', id);
  if (!r) return null;
  if (thumb && r.thumb) return { mime: 'image/jpeg', data: r.thumb };
  return { mime: r.mime, data: r.data };
}

export function imageIdForRemote(db: Db, url: string): number | null {
  return db.get<any>('SELECT id FROM images WHERE remote_url = ?', url)?.id ?? null;
}

export { normLike };
