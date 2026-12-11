/**
 * Comparación y aplicación de registros del catálogo sobre SQLite.
 *
 * Reglas de seguridad:
 *  - Nunca se elimina nada del catálogo local.
 *  - Sólo se actualizan los campos que la fuente aporta (no nulos).
 *  - Los campos "createOnly" sólo se usan al crear.
 *  - Los contenidos de productos y los alias sólo se amplían (unión), nunca se reducen.
 *  - La colección personal (packs, piezas, montajes originales) jamás se toca aquí.
 */
import type { Db } from '../db';
import { nowIso } from '../db';
import { BRAND_ID_BY_CODE, SLOTS, type Slot } from '../../shared/constants';
import type { BeybladeRecord, PartRecord, ProductRecord } from './records';

export type Entity = 'part' | 'beyblade' | 'product';
export type AnyRecord = PartRecord | BeybladeRecord | ProductRecord;

interface FieldDef {
  key: string;
  col: string;
  label: string;
  json?: boolean;
}

const PART_FIELDS: FieldDef[] = [
  { key: 'name', col: 'name', label: 'Nombre' },
  { key: 'abbreviation', col: 'abbreviation', label: 'Abreviatura' },
  { key: 'jpName', col: 'jp_name', label: 'Nombre japonés' },
  { key: 'westernName', col: 'western_name', label: 'Nombre Hasbro' },
  { key: 'system', col: 'system', label: 'Sistema' },
  { key: 'type', col: 'part_type', label: 'Tipo' },
  { key: 'spin', col: 'spin', label: 'Giro' },
  { key: 'weightG', col: 'weight_g', label: 'Peso (g)' },
  { key: 'description', col: 'description', label: 'Descripción' },
  { key: 'stats', col: 'stats_json', label: 'Estadísticas', json: true },
  { key: 'firstProductCode', col: 'first_product_code', label: 'Primer producto' },
  { key: 'releaseJp', col: 'release_jp', label: 'Lanzamiento JP' },
  { key: 'releaseWest', col: 'release_west', label: 'Lanzamiento occidental' },
  { key: 'imageUrl', col: 'image_url', label: 'Imagen' },
  { key: 'sourceRef', col: 'source_ref', label: 'Referencia de la fuente' },
  { key: 'sourceUrl', col: 'source_url', label: 'URL de la fuente' },
];

const BEY_FIELDS: FieldDef[] = [
  { key: 'name', col: 'name', label: 'Nombre' },
  { key: 'westernName', col: 'western_name', label: 'Nombre Hasbro' },
  { key: 'jpName', col: 'jp_name', label: 'Nombre japonés' },
  { key: 'system', col: 'system', label: 'Sistema' },
  { key: 'type', col: 'bey_type', label: 'Tipo' },
  { key: 'spin', col: 'spin', label: 'Giro' },
  { key: 'colorVariant', col: 'color_variant', label: 'Variante de color' },
  { key: 'description', col: 'description', label: 'Descripción' },
  { key: 'imageUrl', col: 'image_url', label: 'Imagen' },
  { key: 'sourceRef', col: 'source_ref', label: 'Referencia de la fuente' },
  { key: 'sourceUrl', col: 'source_url', label: 'URL de la fuente' },
];

const PRODUCT_FIELDS: FieldDef[] = [
  { key: 'name', col: 'name', label: 'Nombre' },
  { key: 'jpName', col: 'jp_name', label: 'Nombre japonés' },
  { key: 'productType', col: 'product_type', label: 'Tipo de producto' },
  { key: 'series', col: 'series', label: 'Serie' },
  { key: 'system', col: 'system', label: 'Sistema' },
  { key: 'region', col: 'region', label: 'Región' },
  { key: 'releaseDate', col: 'release_date', label: 'Fecha de lanzamiento' },
  { key: 'priceText', col: 'price_text', label: 'Precio oficial' },
  { key: 'imageUrl', col: 'image_url', label: 'Imagen' },
  { key: 'officialUrl', col: 'official_url', label: 'Página oficial' },
  { key: 'sourceRef', col: 'source_ref', label: 'Referencia de la fuente' },
  { key: 'sourceUrl', col: 'source_url', label: 'URL de la fuente' },
];

const FIELDS: Record<Entity, FieldDef[]> = { part: PART_FIELDS, beyblade: BEY_FIELDS, product: PRODUCT_FIELDS };
const TABLE: Record<Entity, string> = { part: 'catalog_parts', beyblade: 'catalog_beyblades', product: 'catalog_products' };

export interface FieldChange {
  field: string;
  label: string;
  from: unknown;
  to: unknown;
}

export interface DiffResult {
  localId: number | null;
  userModified: boolean;
  changes: FieldChange[];
  /** Dependencias (uids de piezas / beyblades) que no existen en local. */
  missingRefs: { entity: Entity; uid: string }[];
}

function brandId(code: string | undefined): number {
  return BRAND_ID_BY_CODE[code ?? 'other'] ?? 3;
}

function isEmpty(v: unknown) {
  return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
}

function sameValue(a: unknown, b: unknown, json?: boolean): boolean {
  if (json) return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return String(a ?? '') === String(b ?? '');
}

export function findLocal(db: Db, entity: Entity, rec: AnyRecord): { id: number; user_modified: number } | undefined {
  const t = TABLE[entity];
  const byUid = db.get<any>(`SELECT id, user_modified FROM ${t} WHERE uid = ?`, rec.uid);
  if (byUid) return byUid;
  if (entity === 'part') {
    const p = rec as PartRecord;
    return db.get<any>(`SELECT id, user_modified FROM catalog_parts WHERE kind = ? AND lower(name) = lower(?)`, p.kind, p.name);
  }
  if (entity === 'beyblade') {
    return db.get<any>(`SELECT id, user_modified FROM catalog_beyblades WHERE lower(name) = lower(?)`, rec.name);
  }
  const pr = rec as ProductRecord;
  if (pr.code && !/-00$/.test(pr.code)) {
    const rows = db.all<any>(`SELECT id, user_modified FROM catalog_products WHERE brand_id = ? AND product_code = ?`, brandId(pr.brand), pr.code);
    if (rows.length === 1) return rows[0];
  }
  return undefined;
}

function partIdByUid(db: Db, uid: string): number | undefined {
  return db.get<{ id: number }>('SELECT id FROM catalog_parts WHERE uid = ?', uid)?.id;
}
function beyIdByUid(db: Db, uid: string): number | undefined {
  return db.get<{ id: number }>('SELECT id FROM catalog_beyblades WHERE uid = ?', uid)?.id;
}

function splitAliases(s: string | null | undefined): string[] {
  return (s ?? '')
    .split('|')
    .map((x) => x.trim())
    .filter(Boolean);
}

export function diffRecord(db: Db, entity: Entity, rec: AnyRecord): DiffResult {
  const local = findLocal(db, entity, rec);
  const missingRefs: DiffResult['missingRefs'] = [];

  if (entity === 'beyblade') {
    for (const [, uid] of Object.entries((rec as BeybladeRecord).parts ?? {})) {
      if (uid && !partIdByUid(db, uid)) missingRefs.push({ entity: 'part', uid });
    }
  }
  if (entity === 'product') {
    for (const c of (rec as ProductRecord).contents ?? []) {
      if (c.beyblade && !beyIdByUid(db, c.beyblade)) missingRefs.push({ entity: 'beyblade', uid: c.beyblade });
      if (c.part && !partIdByUid(db, c.part)) missingRefs.push({ entity: 'part', uid: c.part });
    }
  }

  if (!local) return { localId: null, userModified: false, changes: [], missingRefs };

  const row = db.get<any>(`SELECT * FROM ${TABLE[entity]} WHERE id = ?`, local.id)!;
  const createOnly = new Set(rec.createOnly ?? []);
  const changes: FieldChange[] = [];
  for (const f of FIELDS[entity]) {
    if (createOnly.has(f.key)) continue;
    const v = (rec as any)[f.key];
    if (isEmpty(v)) continue;
    const cur = f.json ? (row[f.col] ? JSON.parse(row[f.col]) : null) : row[f.col];
    if (!sameValue(cur, v, f.json)) changes.push({ field: f.key, label: f.label, from: cur, to: v });
  }

  if (entity === 'part') {
    const p = rec as PartRecord;
    const cur = splitAliases(row.aliases);
    const add = (p.aliases ?? []).filter((a) => !cur.some((c) => c.toLowerCase() === a.toLowerCase()));
    if (add.length) changes.push({ field: 'aliases', label: 'Alias', from: cur.join(', '), to: [...cur, ...add].join(', ') });
  }

  if (entity === 'beyblade') {
    const b = rec as BeybladeRecord;
    const curParts = db.all<{ slot: string; uid: string; name: string }>(
      `SELECT bp.slot, p.uid, p.name FROM catalog_beyblade_parts bp JOIN catalog_parts p ON p.id = bp.part_id WHERE bp.beyblade_id = ?`,
      local.id,
    );
    const curMap = new Map(curParts.map((c) => [c.slot, c.uid]));
    for (const slot of SLOTS) {
      const want = b.parts?.[slot];
      if (!want) continue;
      if (curMap.get(slot) !== want) changes.push({ field: `parts.${slot}`, label: `Montaje oficial (${slot})`, from: curMap.get(slot) ?? null, to: want });
    }
  }

  if (entity === 'product') {
    const pr = rec as ProductRecord;
    const curKeys = new Set(
      db
        .all<any>(
          `SELECT b.uid buid, p.uid puid, pc.variant_code FROM product_components pc
           LEFT JOIN catalog_beyblades b ON b.id = pc.beyblade_id LEFT JOIN catalog_parts p ON p.id = pc.part_id
           WHERE pc.product_id = ?`,
          local.id,
        )
        .map((r) => `${r.buid ?? ''}|${r.puid ?? ''}|${r.variant_code ?? ''}`),
    );
    const missing = (pr.contents ?? []).filter((c) => !curKeys.has(`${c.beyblade ?? ''}|${c.part ?? ''}|${c.variant ?? ''}`));
    if (missing.length) {
      changes.push({
        field: 'contents',
        label: 'Contenido del producto',
        from: `${curKeys.size} componente(s)`,
        to: `+${missing.length}: ${missing.map((m) => (m.variant ? m.variant + ' ' : '') + (m.beyblade ?? m.part)).join(', ')}`,
      });
    }
  }

  return { localId: local.id, userModified: !!local.user_modified, changes, missingRefs };
}

/**
 * Inserta o actualiza un registro. Devuelve el id local.
 * Las referencias deben existir (el motor de sincronización resuelve dependencias antes).
 */
export function applyRecord(db: Db, entity: Entity, rec: AnyRecord, sourceId: number | null): number {
  const local = findLocal(db, entity, rec);
  const table = TABLE[entity];
  const createOnly = new Set(rec.createOnly ?? []);
  const ts = nowIso();
  const verification = rec.incomplete ? 'pending' : 'complete';
  let id: number;

  if (!local) {
    const cols: string[] = ['uid', 'source_id', 'verification', 'created_at', 'updated_at'];
    const vals: any[] = [rec.uid, sourceId, verification, ts, ts];
    if (entity === 'part') {
      cols.push('kind', 'aliases');
      vals.push((rec as PartRecord).kind, ((rec as PartRecord).aliases ?? []).join('|'));
    }
    if (entity === 'product') {
      const pr = rec as ProductRecord;
      cols.push('brand_id', 'product_code');
      vals.push(brandId(pr.brand), pr.code ?? null);
    }
    for (const f of FIELDS[entity]) {
      const v = (rec as any)[f.key];
      if (isEmpty(v)) continue;
      cols.push(f.col);
      vals.push(f.json ? JSON.stringify(v) : v);
    }
    if (entity === 'product' && !cols.includes('product_type')) {
      cols.push('product_type');
      vals.push('other');
    }
    id = db.insert(`INSERT INTO ${table}(${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...vals);
  } else {
    id = local.id;
    const sets: string[] = [];
    const vals: any[] = [];
    for (const f of FIELDS[entity]) {
      if (createOnly.has(f.key)) continue;
      const v = (rec as any)[f.key];
      if (isEmpty(v)) continue;
      sets.push(`${f.col} = ?`);
      vals.push(f.json ? JSON.stringify(v) : v);
    }
    if (entity === 'part') {
      const row = db.get<any>('SELECT aliases FROM catalog_parts WHERE id = ?', id)!;
      const cur = splitAliases(row.aliases);
      for (const a of (rec as PartRecord).aliases ?? []) if (!cur.some((c) => c.toLowerCase() === a.toLowerCase())) cur.push(a);
      sets.push('aliases = ?');
      vals.push(cur.join('|'));
    }
    // El uid de la fuente sustituye a uno manual sólo si no hay conflicto.
    const uidOwner = db.get<any>(`SELECT id FROM ${table} WHERE uid = ?`, rec.uid);
    if (!uidOwner) {
      sets.push('uid = ?');
      vals.push(rec.uid);
    }
    if (!rec.incomplete) sets.push(`verification = CASE WHEN verification = 'pending' THEN 'complete' ELSE verification END`);
    sets.push('updated_at = ?');
    vals.push(ts);
    if (sourceId) {
      sets.push('source_id = COALESCE(source_id, ?)');
      vals.push(sourceId);
    }
    db.run(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, ...vals, id);
  }

  if (entity === 'beyblade') {
    const b = rec as BeybladeRecord;
    for (const slot of SLOTS) {
      const uid = b.parts?.[slot as Slot];
      if (!uid) continue;
      const pid = partIdByUid(db, uid);
      if (!pid) continue;
      db.run(
        `INSERT INTO catalog_beyblade_parts(beyblade_id, slot, part_id) VALUES (?,?,?)
         ON CONFLICT(beyblade_id, slot) DO UPDATE SET part_id = excluded.part_id`,
        id,
        slot,
        pid,
      );
    }
  }

  if (entity === 'product') {
    const pr = rec as ProductRecord;
    for (const c of pr.contents ?? []) {
      const bid = c.beyblade ? beyIdByUid(db, c.beyblade) : null;
      const pid = c.part ? partIdByUid(db, c.part) : null;
      if (!bid && !pid) continue;
      db.run(
        `INSERT OR IGNORE INTO product_components(product_id, beyblade_id, part_id, quantity, variant_code, is_random) VALUES (?,?,?,?,?,?)`,
        id,
        bid ?? null,
        pid ?? null,
        c.quantity ?? 1,
        c.variant ?? null,
        c.random ? 1 : 0,
      );
    }
  }
  return id;
}
