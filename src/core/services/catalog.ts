import type { Db } from '../db';
import { nowIso } from '../db';
import { VaultError, assert, cleanStr, parseJson, searchNorm, slugify } from '../util';
import { familySql, PART_KINDS, SLOTS, type PartKind, type Slot } from '../../shared/constants';
import { logEvent } from './history';

import { tc } from '../i18n';

export interface CatalogPart {
  id: number;
  uid: string;
  kind: PartKind;
  name: string;
  abbreviation: string | null;
  jpName: string | null;
  westernName: string | null;
  aliases: string[];
  system: string | null;
  partType: string | null;
  spin: string | null;
  weightG: number | null;
  description: string | null;
  stats: Record<string, number> | null;
  firstProductCode: string | null;
  releaseJp: string | null;
  releaseWest: string | null;
  imageUrl: string | null;
  imageId: number | null;
  sourceName: string | null;
  sourceRef: string | null;
  sourceUrl: string | null;
  verification: string;
  userModified: boolean;
  notes: string | null;
  ownedCount: number;
  freeCount: number;
}

export function mapPart(r: any): CatalogPart {
  return {
    id: r.id,
    uid: r.uid,
    kind: r.kind,
    name: r.name,
    abbreviation: r.abbreviation,
    jpName: r.jp_name,
    westernName: r.western_name,
    aliases: (r.aliases ?? '').split('|').filter(Boolean),
    system: r.system,
    partType: r.part_type,
    spin: r.spin,
    weightG: r.weight_g,
    // Limpia títulos de sección del wiki ("===Rulings===") que pudieran venir en datos antiguos.
    description: r.description ? String(r.description).replace(/\s*={2,}\s*([^=]+?)\s*={2,}\s*/g, '\n\n$1: ') : r.description,
    stats: parseJson(r.stats_json, null),
    firstProductCode: r.first_product_code,
    releaseJp: r.release_jp,
    releaseWest: r.release_west,
    imageUrl: r.image_url,
    imageId: r.image_id,
    sourceName: r.source_name ?? null,
    sourceRef: r.source_ref,
    sourceUrl: r.source_url,
    verification: r.verification,
    userModified: !!r.user_modified,
    notes: r.notes,
    ownedCount: Number(r.owned_count ?? 0),
    freeCount: Number(r.free_count ?? 0),
  };
}

const PART_SELECT = `
  SELECT p.*, s.name AS source_name,
    (SELECT COUNT(*) FROM physical_pieces pp WHERE pp.part_id = p.id AND pp.status IN ('owned','damaged')) AS owned_count,
    (SELECT COUNT(*) FROM physical_pieces pp WHERE pp.part_id = p.id AND pp.status IN ('owned','damaged')
        AND NOT EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = pp.id)
        AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.piece_id = pp.id)) AS free_count
  FROM catalog_parts p LEFT JOIN catalog_sources s ON s.id = p.source_id`;

export interface PartFilter {
  kind?: PartKind | PartKind[];
  family?: 'blade' | 'ratchet' | 'bit' | 'other';
  search?: string;
  system?: string;
  verification?: string;
  ownedOnly?: boolean;
  limit?: number;
}

export function listParts(db: Db, f: PartFilter = {}): CatalogPart[] {
  const where: string[] = [];
  const params: any[] = [];
  const kinds = f.kind ? (Array.isArray(f.kind) ? f.kind : [f.kind]) : null;
  if (kinds) {
    where.push(`p.kind IN (${kinds.map(() => '?').join(',')})`);
    params.push(...kinds);
  }
  if (f.family) where.push(familySql(f.family));
  if (f.system) {
    where.push('p.system = ?');
    params.push(f.system);
  }
  if (f.verification) {
    where.push('p.verification = ?');
    params.push(f.verification);
  }
  if (f.search) {
    where.push(`(vnorm(p.name) LIKE ? OR vnorm(p.abbreviation) = ? OR vnorm(p.aliases) LIKE ? OR vnorm(p.western_name) LIKE ? OR p.jp_name LIKE ?)`);
    const n = normLike(f.search);
    params.push(n, n.replace(/%/g, ''), n, n, `%${f.search}%`);
  }
  const sql = `SELECT * FROM (${PART_SELECT}) p ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ${f.ownedOnly ? (where.length ? ' AND ' : ' WHERE ') + 'p.owned_count > 0' : ''}
    ORDER BY CASE p.kind WHEN 'blade' THEN 0 WHEN 'lock_chip' THEN 1 WHEN 'main_blade' THEN 2 WHEN 'assist_blade' THEN 3 WHEN 'over_blade' THEN 4 WHEN 'metal_blade' THEN 5 WHEN 'ratchet' THEN 6 WHEN 'bit' THEN 7 ELSE 8 END, p.name COLLATE NOCASE
    LIMIT ?`;
  const rows = db.all(sql, ...params, f.limit ?? 5000).map(mapPart);
  return f.search ? rankBySearch(rows, f.search, (p) => [p.name, p.abbreviation, p.westernName]) : rows;
}

/** Ordena: coincidencia exacta > abreviatura exacta > empieza por > contiene. */
export function rankBySearch<T>(rows: T[], q: string, fields: (r: T) => (string | null | undefined)[]): T[] {
  const n = searchNorm(q);
  const score = (r: T) => {
    const [name, abbr, ...rest] = fields(r).map((x) => searchNorm(x));
    if (name === n) return 0;
    if (abbr && abbr === n) return 1;
    if (rest.some((x) => x === n)) return 2;
    if (name.startsWith(n)) return 3;
    return 4;
  };
  return rows
    .map((r, i) => ({ r, i, s: score(r) }))
    .sort((a, b) => a.s - b.s || a.i - b.i)
    .map((x) => x.r);
}

export function normLike(s: string): string {
  return '%' + s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s\-_.'’/]+/g, '') + '%';
}

export function getPart(db: Db, id: number) {
  const r = db.get(`SELECT * FROM (${PART_SELECT}) p WHERE p.id = ?`, id);
  assert(r, 'not_found', tc("Pieza de catálogo no encontrada"));
  const part = mapPart(r);
  const products = db.all<any>(
    `SELECT DISTINCT pr.id, pr.name, pr.product_code, pr.brand_id, pr.product_type, b.name AS beyblade_name, pc.variant_code,
       EXISTS(SELECT 1 FROM wishlist w WHERE w.product_id = pr.id) AS wished
     FROM catalog_beyblade_parts bp
     JOIN catalog_beyblades b ON b.id = bp.beyblade_id
     JOIN product_components pc ON pc.beyblade_id = b.id
     JOIN catalog_products pr ON pr.id = pc.product_id
     WHERE bp.part_id = ?
     UNION
     SELECT DISTINCT pr.id, pr.name, pr.product_code, pr.brand_id, pr.product_type, NULL, pc.variant_code,
       EXISTS(SELECT 1 FROM wishlist w WHERE w.product_id = pr.id)
     FROM product_components pc JOIN catalog_products pr ON pr.id = pc.product_id WHERE pc.part_id = ?
     ORDER BY 3`,
    id,
    id,
  );
  const beyblades = db.all<any>(
    `SELECT b.id, b.name, b.western_name FROM catalog_beyblade_parts bp JOIN catalog_beyblades b ON b.id = bp.beyblade_id WHERE bp.part_id = ? ORDER BY b.name`,
    id,
  );
  return { part, products, beyblades };
}

export interface PartInput {
  kind: PartKind;
  name: string;
  abbreviation?: string | null;
  jpName?: string | null;
  westernName?: string | null;
  aliases?: string[];
  system?: string | null;
  partType?: string | null;
  spin?: string | null;
  weightG?: number | null;
  description?: string | null;
  imageUrl?: string | null;
  notes?: string | null;
}

export function manualSourceId(db: Db): number {
  return db.get<{ id: number }>(`SELECT id FROM catalog_sources WHERE key = 'manual'`)!.id;
}

export function createPart(db: Db, input: PartInput): number {
  assert(PART_KINDS.includes(input.kind), 'invalid', tc("Tipo de pieza no válido"));
  const name = cleanStr(input.name);
  assert(name, 'invalid', tc("El nombre de la pieza es obligatorio"));
  const exists = db.get<any>('SELECT id FROM catalog_parts WHERE kind = ? AND lower(name) = lower(?)', input.kind, name);
  if (exists) throw new VaultError('duplicate', tc("Ya existe la pieza \"{0}\" en el catálogo", name), { id: exists.id });
  let uid = `${input.kind}:${slugify(name)}`;
  if (db.get('SELECT 1 FROM catalog_parts WHERE uid = ?', uid)) uid = `${uid}-user-${Date.now()}`;
  return db.insert(
    `INSERT INTO catalog_parts(uid, kind, name, abbreviation, jp_name, western_name, aliases, system, part_type, spin, weight_g, description, image_url, notes, source_id, verification, user_modified)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'user',1)`,
    uid,
    input.kind,
    name,
    cleanStr(input.abbreviation),
    cleanStr(input.jpName),
    cleanStr(input.westernName),
    (input.aliases ?? []).map((a) => a.trim()).filter(Boolean).join('|'),
    cleanStr(input.system),
    cleanStr(input.partType),
    cleanStr(input.spin),
    input.weightG ?? null,
    cleanStr(input.description),
    cleanStr(input.imageUrl),
    cleanStr(input.notes),
    manualSourceId(db),
  );
}

export function updatePart(db: Db, id: number, input: Partial<PartInput> & { verification?: string }): void {
  const cur = db.get<any>('SELECT * FROM catalog_parts WHERE id = ?', id);
  assert(cur, 'not_found', tc("Pieza de catálogo no encontrada"));
  const name = input.name !== undefined ? cleanStr(input.name) : cur.name;
  assert(name, 'invalid', tc("El nombre de la pieza es obligatorio"));
  const dup = db.get<any>('SELECT id FROM catalog_parts WHERE kind = ? AND lower(name) = lower(?) AND id <> ?', input.kind ?? cur.kind, name, id);
  if (dup) throw new VaultError('duplicate', tc("Ya existe otra pieza llamada \"{0}\"", name));
  const pick = (k: keyof PartInput, col: string) => (input[k] !== undefined ? (typeof input[k] === 'string' ? cleanStr(input[k]) : input[k]) : cur[col]);
  db.run(
    `UPDATE catalog_parts SET kind=?, name=?, abbreviation=?, jp_name=?, western_name=?, aliases=?, system=?, part_type=?, spin=?, weight_g=?, description=?, image_url=?, notes=?,
       verification=?, user_modified=1, updated_at=? WHERE id=?`,
    input.kind ?? cur.kind,
    name,
    pick('abbreviation', 'abbreviation'),
    pick('jpName', 'jp_name'),
    pick('westernName', 'western_name'),
    input.aliases ? input.aliases.map((a) => a.trim()).filter(Boolean).join('|') : cur.aliases,
    pick('system', 'system'),
    pick('partType', 'part_type'),
    pick('spin', 'spin'),
    pick('weightG', 'weight_g'),
    pick('description', 'description'),
    pick('imageUrl', 'image_url'),
    pick('notes', 'notes'),
    input.verification ?? cur.verification,
    nowIso(),
    id,
  );
}

/** Busca una pieza por nombre/abreviatura/alias; si no existe la crea como pieza de usuario. */
export function ensurePart(db: Db, kind: PartKind, name: string): number {
  const n = cleanStr(name);
  assert(n, 'invalid', tc("Nombre de pieza vacío"));
  const found =
    db.get<any>('SELECT id FROM catalog_parts WHERE kind = ? AND lower(name) = lower(?)', kind, n) ??
    db.get<any>('SELECT id FROM catalog_parts WHERE kind = ? AND (vnorm(name) = vnorm(?) OR lower(abbreviation) = lower(?) OR lower(western_name) = lower(?))', kind, n, n, n) ??
    db.get<any>(`SELECT id FROM catalog_parts WHERE kind = ? AND ('|' || lower(aliases) || '|') LIKE ?`, kind, `%|${n.toLowerCase()}|%`);
  if (found) return found.id;
  return createPart(db, { kind, name: n });
}

export function deletePart(db: Db, id: number): void {
  const cur = db.get<any>('SELECT * FROM catalog_parts WHERE id = ?', id);
  assert(cur, 'not_found', tc("Pieza no encontrada"));
  const used =
    db.get<any>('SELECT 1 x FROM physical_pieces WHERE part_id = ?', id) ||
    db.get<any>('SELECT 1 x FROM catalog_beyblade_parts WHERE part_id = ?', id) ||
    db.get<any>('SELECT 1 x FROM build_components WHERE part_id = ?', id) ||
    db.get<any>('SELECT 1 x FROM original_configuration_components WHERE part_id = ?', id) ||
    db.get<any>('SELECT 1 x FROM product_components WHERE part_id = ?', id);
  if (used) throw new VaultError('in_use', tc("No se puede eliminar: la pieza está en uso en el catálogo, tu inventario o tus builds."));
  db.run('DELETE FROM catalog_parts WHERE id = ?', id);
}

// ------------------------------------------------------------------ Beyblades del catálogo

export interface CatalogBeyblade {
  id: number;
  uid: string;
  name: string;
  westernName: string | null;
  jpName: string | null;
  system: string | null;
  beyType: string | null;
  spin: string | null;
  colorVariant: string | null;
  description: string | null;
  imageUrl: string | null;
  imageId: number | null;
  sourceName: string | null;
  sourceRef: string | null;
  sourceUrl: string | null;
  verification: string;
  userModified: boolean;
  parts: { slot: Slot; partId: number; name: string; abbreviation: string | null; kind: PartKind; imageUrl: string | null; imageId: number | null }[];
}

function beyParts(db: Db, id: number) {
  return db
    .all<any>(
      `SELECT bp.slot, p.id part_id, p.name, p.abbreviation, p.kind, p.image_url, p.image_id FROM catalog_beyblade_parts bp JOIN catalog_parts p ON p.id = bp.part_id WHERE bp.beyblade_id = ?`,
      id,
    )
    .sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot))
    .map((r) => ({ slot: r.slot, partId: r.part_id, name: r.name, abbreviation: r.abbreviation, kind: r.kind, imageUrl: r.image_url, imageId: r.image_id }));
}

export function mapCatalogBey(db: Db, r: any): CatalogBeyblade {
  return {
    id: r.id,
    uid: r.uid,
    name: r.name,
    westernName: r.western_name,
    jpName: r.jp_name,
    system: r.system,
    beyType: r.bey_type,
    spin: r.spin,
    colorVariant: r.color_variant,
    description: r.description,
    imageUrl: r.image_url,
    imageId: r.image_id,
    sourceName: r.source_name ?? null,
    sourceRef: r.source_ref,
    sourceUrl: r.source_url,
    verification: r.verification,
    userModified: !!r.user_modified,
    parts: beyParts(db, r.id),
  };
}

export function listCatalogBeyblades(db: Db, f: { search?: string; system?: string; partId?: number; limit?: number } = {}): CatalogBeyblade[] {
  const where: string[] = [];
  const params: any[] = [];
  if (f.search) {
    where.push('(vnorm(b.name) LIKE ? OR vnorm(b.western_name) LIKE ? OR b.jp_name LIKE ?)');
    const n = normLike(f.search);
    params.push(n, n, `%${f.search}%`);
  }
  if (f.system) {
    where.push('b.system = ?');
    params.push(f.system);
  }
  if (f.partId) {
    where.push('EXISTS (SELECT 1 FROM catalog_beyblade_parts bp WHERE bp.beyblade_id = b.id AND bp.part_id = ?)');
    params.push(f.partId);
  }
  return db
    .all<any>(
      `SELECT b.*, s.name source_name FROM catalog_beyblades b LEFT JOIN catalog_sources s ON s.id = b.source_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.name COLLATE NOCASE LIMIT ?`,
      ...params,
      f.limit ?? 3000,
    )
    .map((r) => mapCatalogBey(db, r));
}

export function getCatalogBeyblade(db: Db, id: number) {
  const r = db.get<any>(`SELECT b.*, s.name source_name FROM catalog_beyblades b LEFT JOIN catalog_sources s ON s.id = b.source_id WHERE b.id = ?`, id);
  assert(r, 'not_found', tc("Beyblade de catálogo no encontrado"));
  const products = db.all<any>(
    `SELECT pr.id, pr.name, pr.product_code, pr.brand_id, pr.product_type, pc.variant_code FROM product_components pc JOIN catalog_products pr ON pr.id = pc.product_id WHERE pc.beyblade_id = ? ORDER BY pr.brand_id, pr.product_code`,
    id,
  );
  return { beyblade: mapCatalogBey(db, r), products };
}

export interface CatalogBeybladeInput {
  name: string;
  westernName?: string | null;
  system?: string | null;
  beyType?: string | null;
  spin?: string | null;
  colorVariant?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  parts: Partial<Record<Slot, number>>;
}

export function saveCatalogBeyblade(db: Db, input: CatalogBeybladeInput, id?: number): number {
  const name = cleanStr(input.name);
  assert(name, 'invalid', tc("El nombre del Beyblade es obligatorio"));
  return db.tx(() => {
    let bid = id;
    if (bid) {
      db.run(
        `UPDATE catalog_beyblades SET name=?, western_name=?, system=?, bey_type=?, spin=?, color_variant=?, description=?, image_url=?, user_modified=1, updated_at=? WHERE id=?`,
        name,
        cleanStr(input.westernName),
        cleanStr(input.system),
        cleanStr(input.beyType),
        cleanStr(input.spin),
        cleanStr(input.colorVariant),
        cleanStr(input.description),
        cleanStr(input.imageUrl),
        nowIso(),
        bid,
      );
      db.run('DELETE FROM catalog_beyblade_parts WHERE beyblade_id = ?', bid);
    } else {
      let uid = `bey:${slugify(name)}`;
      if (db.get('SELECT 1 FROM catalog_beyblades WHERE uid = ?', uid)) uid = `${uid}-user-${Date.now()}`;
      bid = db.insert(
        `INSERT INTO catalog_beyblades(uid, name, western_name, system, bey_type, spin, color_variant, description, image_url, source_id, verification, user_modified)
         VALUES (?,?,?,?,?,?,?,?,?,?,'user',1)`,
        uid,
        name,
        cleanStr(input.westernName),
        cleanStr(input.system),
        cleanStr(input.beyType),
        cleanStr(input.spin),
        cleanStr(input.colorVariant),
        cleanStr(input.description),
        cleanStr(input.imageUrl),
        manualSourceId(db),
      );
    }
    for (const [slot, pid] of Object.entries(input.parts)) {
      if (!pid) continue;
      checkPartKind(db, pid, slot as Slot);
      db.run('INSERT INTO catalog_beyblade_parts(beyblade_id, slot, part_id) VALUES (?,?,?)', bid, slot, pid);
    }
    return bid!;
  });
}

export function checkPartKind(db: Db, partId: number, slot: Slot) {
  const p = db.get<any>('SELECT kind, name FROM catalog_parts WHERE id = ?', partId);
  assert(p, 'not_found', tc("Pieza de catálogo no encontrada"));
  if (p.kind !== slot) throw new VaultError('kind_mismatch', tc("\"{0}\" no es una pieza de tipo {1}", p.name, slot));
}

// ------------------------------------------------------------------ Productos del catálogo

export interface ProductFilter {
  brandId?: number;
  productType?: string;
  search?: string;
  verification?: string;
  system?: string;
  limit?: number;
}

export function mapProduct(r: any) {
  return {
    id: r.id as number,
    uid: r.uid as string,
    brandId: r.brand_id as number,
    productCode: r.product_code as string | null,
    name: r.name as string,
    jpName: r.jp_name as string | null,
    productType: r.product_type as string,
    series: r.series as string | null,
    system: r.system as string | null,
    region: r.region as string | null,
    releaseDate: r.release_date as string | null,
    priceText: r.price_text as string | null,
    imageUrl: r.image_url as string | null,
    imageId: r.image_id as number | null,
    officialUrl: r.official_url as string | null,
    sourceName: (r.source_name ?? null) as string | null,
    sourceRef: r.source_ref as string | null,
    sourceUrl: r.source_url as string | null,
    verification: r.verification as string,
    userModified: !!r.user_modified,
    notes: r.notes as string | null,
    componentCount: Number(r.component_count ?? 0),
    ownedCount: Number(r.owned_count ?? 0),
  };
}
export type CatalogProduct = ReturnType<typeof mapProduct>;

export function listProducts(db: Db, f: ProductFilter = {}): CatalogProduct[] {
  const where: string[] = [];
  const params: any[] = [];
  if (f.brandId) {
    where.push('pr.brand_id = ?');
    params.push(f.brandId);
  }
  if (f.productType) {
    where.push('pr.product_type = ?');
    params.push(f.productType);
  }
  if (f.verification) {
    where.push('pr.verification = ?');
    params.push(f.verification);
  }
  if (f.system) {
    where.push('pr.system = ?');
    params.push(f.system);
  }
  if (f.search) {
    const n = normLike(f.search);
    where.push(`(vnorm(pr.name) LIKE ? OR vnorm(pr.product_code) LIKE ? OR pr.jp_name LIKE ? OR EXISTS (
       SELECT 1 FROM product_components pc JOIN catalog_beyblades b ON b.id = pc.beyblade_id
       WHERE pc.product_id = pr.id AND (vnorm(b.name) LIKE ? OR vnorm(b.western_name) LIKE ?)))`);
    params.push(n, n, `%${f.search}%`, n, n);
  }
  const rows = db
    .all<any>(
      `SELECT pr.*, s.name source_name,
        (SELECT COUNT(*) FROM product_components pc WHERE pc.product_id = pr.id) component_count,
        (SELECT COUNT(*) FROM collection_packs cp WHERE cp.catalog_product_id = pr.id) owned_count
       FROM catalog_products pr LEFT JOIN catalog_sources s ON s.id = pr.source_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY pr.release_date IS NULL, pr.release_date DESC, pr.product_code COLLATE NOCASE LIMIT ?`,
      ...params,
      f.limit ?? 3000,
    )
    .map(mapProduct);
  // Un código exacto (BX-01, F9580…) aparece primero.
  return f.search ? rankBySearch(rows, f.search, (p) => [p.productCode, null, p.name]) : rows;
}

export function getProduct(db: Db, id: number) {
  const r = db.get<any>(
    `SELECT pr.*, s.name source_name,
       (SELECT COUNT(*) FROM product_components pc WHERE pc.product_id = pr.id) component_count,
       (SELECT COUNT(*) FROM collection_packs cp WHERE cp.catalog_product_id = pr.id) owned_count,
       EXISTS(SELECT 1 FROM wishlist w WHERE w.product_id = pr.id) wished
     FROM catalog_products pr LEFT JOIN catalog_sources s ON s.id = pr.source_id WHERE pr.id = ?`,
    id,
  );
  assert(r, 'not_found', tc("Producto de catálogo no encontrado"));
  const comps = db.all<any>('SELECT * FROM product_components WHERE product_id = ? ORDER BY variant_code, id', id);
  const contents = comps.map((c) => ({
    id: c.id as number,
    quantity: c.quantity as number,
    variantCode: c.variant_code as string | null,
    isRandom: !!c.is_random,
    beyblade: c.beyblade_id ? mapCatalogBey(db, db.get<any>('SELECT * FROM catalog_beyblades WHERE id = ?', c.beyblade_id)) : null,
    part: c.part_id ? mapPart(db.get<any>(`SELECT * FROM (${PART_SELECT}) p WHERE p.id = ?`, c.part_id)) : null,
  }));
  return { product: mapProduct(r), contents, wished: !!r.wished };
}

export interface ProductInput {
  brandId: number;
  productCode?: string | null;
  name: string;
  jpName?: string | null;
  productType: string;
  series?: string | null;
  system?: string | null;
  region?: string | null;
  releaseDate?: string | null;
  priceText?: string | null;
  imageUrl?: string | null;
  notes?: string | null;
  contents?: { beybladeId?: number; partId?: number; quantity?: number; variantCode?: string | null; isRandom?: boolean }[];
}

export function saveProduct(db: Db, input: ProductInput, id?: number): number {
  const name = cleanStr(input.name);
  assert(name, 'invalid', tc("El nombre del producto es obligatorio"));
  const code = cleanStr(input.productCode);
  return db.tx(() => {
    if (code && !/-00$/.test(code)) {
      const dup = db.get<any>('SELECT id FROM catalog_products WHERE brand_id = ? AND product_code = ? AND id <> ?', input.brandId, code, id ?? 0);
      if (dup) throw new VaultError('duplicate', tc("Ya existe un producto con el código {0} para esa marca", code), { id: dup.id });
    }
    let pid = id;
    const vals = [
      input.brandId,
      code,
      name,
      cleanStr(input.jpName),
      input.productType || 'other',
      cleanStr(input.series),
      cleanStr(input.system),
      cleanStr(input.region),
      cleanStr(input.releaseDate),
      cleanStr(input.priceText),
      cleanStr(input.imageUrl),
      cleanStr(input.notes),
    ];
    if (pid) {
      db.run(
        `UPDATE catalog_products SET brand_id=?, product_code=?, name=?, jp_name=?, product_type=?, series=?, system=?, region=?, release_date=?, price_text=?, image_url=?, notes=?, user_modified=1, updated_at=? WHERE id=?`,
        ...vals,
        nowIso(),
        pid,
      );
    } else {
      const brandCode = db.get<any>('SELECT code FROM brands WHERE id = ?', input.brandId)?.code ?? 'other';
      let uid = code && !/-00$/.test(code) ? `${brandCode}:${code}` : code ? `${brandCode}:${code}:${slugify(name)}` : `${brandCode}:name:${slugify(name)}`;
      if (db.get('SELECT 1 FROM catalog_products WHERE uid = ?', uid)) uid = `${uid}-user-${Date.now()}`;
      pid = db.insert(
        `INSERT INTO catalog_products(brand_id, product_code, name, jp_name, product_type, series, system, region, release_date, price_text, image_url, notes, uid, source_id, verification, user_modified)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'user',1)`,
        ...vals,
        uid,
        manualSourceId(db),
      );
    }
    if (input.contents) {
      db.run('DELETE FROM product_components WHERE product_id = ?', pid);
      for (const c of input.contents) {
        if (!c.beybladeId && !c.partId) continue;
        db.run(
          `INSERT OR IGNORE INTO product_components(product_id, beyblade_id, part_id, quantity, variant_code, is_random) VALUES (?,?,?,?,?,?)`,
          pid,
          c.beybladeId ?? null,
          c.beybladeId ? null : c.partId ?? null,
          Math.max(1, c.quantity ?? 1),
          cleanStr(c.variantCode),
          c.isRandom ? 1 : 0,
        );
      }
    }
    return pid!;
  });
}

export function setVerification(db: Db, entity: 'part' | 'beyblade' | 'product', id: number, verification: 'complete' | 'pending' | 'user') {
  const t = entity === 'part' ? 'catalog_parts' : entity === 'beyblade' ? 'catalog_beyblades' : 'catalog_products';
  db.run(`UPDATE ${t} SET verification = ?, user_modified = 1, updated_at = ? WHERE id = ?`, verification, nowIso(), id);
}

export function deleteProduct(db: Db, id: number) {
  const r = db.get<any>('SELECT * FROM catalog_products WHERE id = ?', id);
  assert(r, 'not_found', tc("Producto no encontrado"));
  const src = db.get<any>('SELECT key FROM catalog_sources WHERE id = ?', r.source_id);
  if (src && src.key !== 'manual' && !src.key.startsWith('file:')) {
    throw new VaultError('protected', tc("Los productos procedentes de fuentes automáticas no se eliminan (se volverían a detectar). Puedes editarlos o marcarlos como pendientes."));
  }
  db.tx(() => {
    db.run('UPDATE collection_packs SET catalog_product_id = NULL WHERE catalog_product_id = ?', id);
    db.run('DELETE FROM catalog_products WHERE id = ?', id);
  });
  logEvent(db, { action: 'catalog_updated', summary: tc("Producto de catálogo eliminado: {0}", r.name), entityType: 'catalog_product', entityId: id });
}

export function listSources(db: Db) {
  return db.all<any>('SELECT * FROM catalog_sources ORDER BY id').map((s) => ({
    id: s.id as number,
    key: s.key as string,
    name: s.name as string,
    url: s.url as string | null,
    kind: s.kind as string,
    enabled: !!s.enabled,
    description: s.description as string | null,
    license: s.license as string | null,
    lastSyncAt: s.last_sync_at as string | null,
    lastStatus: s.last_status as string | null,
    lastError: s.last_error as string | null,
  }));
}

export function setSourceEnabled(db: Db, key: string, enabled: boolean) {
  db.run('UPDATE catalog_sources SET enabled = ? WHERE key = ?', enabled ? 1 : 0, key);
}

export function catalogCounts(db: Db) {
  const g = (sql: string) => Number(db.get<any>(sql)!.n);
  return {
    products: g('SELECT COUNT(*) n FROM catalog_products'),
    beyblades: g('SELECT COUNT(*) n FROM catalog_beyblades'),
    parts: g('SELECT COUNT(*) n FROM catalog_parts'),
    blades: g('SELECT COUNT(*) n FROM blade_catalog'),
    ratchets: g('SELECT COUNT(*) n FROM ratchet_catalog'),
    bits: g('SELECT COUNT(*) n FROM bit_catalog'),
    pendingProducts: g(`SELECT COUNT(*) n FROM catalog_products WHERE verification = 'pending'`),
    pendingParts: g(`SELECT COUNT(*) n FROM catalog_parts WHERE verification = 'pending'`),
  };
}
