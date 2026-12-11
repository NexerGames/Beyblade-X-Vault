import type { Db } from '../db';
import { nowIso } from '../db';
import { assert, cleanStr } from '../util';
import { BRAND_NAME, SLOTS, formatConfig, type Slot } from '../../shared/constants';
import { logEvent } from './history';
import { createPieceRow, listPieces } from './inventory';
import { compareConfigs, configText, currentConfig, latestOriginal, originalVersions } from './assembly';
import { checkPartKind, normLike, saveProduct } from './catalog';

import { tc } from '../i18n';

export interface RegisterBeybladeInput {
  name: string;
  catalogBeybladeId?: number | null;
  /** Montaje original: ranura -> pieza de catálogo. */
  parts: Partial<Record<Slot, number>>;
  colors?: Partial<Record<Slot, string>>;
  notes?: string | null;
}

export interface RegisterPackInput {
  catalogProductId?: number | null;
  name: string;
  brandId: number;
  productCode?: string | null;
  reference?: string | null;
  series?: string | null;
  productType?: string;
  purchaseDate?: string | null;
  priceCents?: number | null;
  currency?: string;
  store?: string | null;
  region?: string | null;
  status?: string;
  estimatedValueCents?: number | null;
  notes?: string | null;
  imageId?: number | null;
  beyblades: RegisterBeybladeInput[];
  extraParts?: { partId: number; color?: string | null; quantity?: number }[];
  /** Guarda también el producto en el catálogo (sólo para packs manuales). */
  saveToCatalog?: boolean;
}

/**
 * Registra un pack completo en una sola transacción:
 * pack -> beyblades -> unidades físicas -> montaje original (inmutable) -> montaje actual.
 */
export function registerPack(db: Db, input: RegisterPackInput): { packId: number; beybladeIds: number[]; pieceCodes: string[] } {
  const name = cleanStr(input.name);
  assert(name, 'invalid', tc("El nombre del pack es obligatorio"));
  assert(input.brandId, 'invalid', tc("Selecciona la marca"));
  const hasContent = input.beyblades.length > 0 || (input.extraParts ?? []).some((e) => e.partId);
  assert(hasContent, 'invalid', tc("El pack debe contener al menos un Beyblade o una pieza"));

  return db.tx(() => {
    let catalogProductId = input.catalogProductId ?? null;
    if (!catalogProductId && input.saveToCatalog) {
      catalogProductId = saveProduct(db, {
        brandId: input.brandId,
        productCode: input.productCode,
        name,
        productType: input.productType ?? 'other',
        series: input.series,
        region: input.region,
        contents: (input.extraParts ?? []).map((e) => ({ partId: e.partId, quantity: e.quantity ?? 1 })),
      });
    }
    const packId = db.insert(
      `INSERT INTO collection_packs(catalog_product_id, name, brand_id, product_code, reference, series, product_type, purchase_date, price_cents, currency, store, region, status, estimated_value_cents, notes, image_id)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      catalogProductId,
      name,
      input.brandId,
      cleanStr(input.productCode),
      cleanStr(input.reference),
      cleanStr(input.series),
      input.productType ?? 'other',
      cleanStr(input.purchaseDate),
      input.priceCents ?? null,
      input.currency ?? 'EUR',
      cleanStr(input.store),
      cleanStr(input.region),
      input.status ?? 'in_collection',
      input.estimatedValueCents ?? null,
      cleanStr(input.notes),
      input.imageId ?? null,
    );

    const beybladeIds: number[] = [];
    const pieceCodes: string[] = [];
    const catalogBeysToLink: { beyId: number; parts: Partial<Record<Slot, number>> }[] = [];

    for (const b of input.beyblades) {
      const bname = cleanStr(b.name);
      assert(bname, 'invalid', tc("Cada Beyblade necesita un nombre"));
      const slots = Object.entries(b.parts).filter(([, pid]) => !!pid) as [Slot, number][];
      assert(slots.length > 0, 'invalid', tc("Indica al menos una pieza para {0}", bname));
      const beyId = db.insert(
        `INSERT INTO collection_beyblades(pack_id, catalog_beyblade_id, name, brand_id, notes) VALUES (?,?,?,?,?)`,
        packId,
        b.catalogBeybladeId ?? null,
        bname,
        input.brandId,
        cleanStr(b.notes),
      );
      beybladeIds.push(beyId);
      const cfgId = db.insert('INSERT INTO original_configurations(beyblade_id, version, note) VALUES (?,1,?)', beyId, 'Registro inicial');
      const created: { slot: Slot; id: number; code: string; partName: string }[] = [];
      for (const [slot, partId] of slots) {
        assert(SLOTS.includes(slot), 'invalid_slot', tc("Ranura no válida: {0}", slot));
        checkPartKind(db, partId, slot);
        const piece = createPieceRow(db, {
          partId,
          brandId: input.brandId,
          color: b.colors?.[slot],
          originPackId: packId,
          originBeybladeId: beyId,
          acquiredDate: input.purchaseDate,
        });
        db.run('INSERT INTO original_configuration_components(config_id, slot, part_id, piece_id) VALUES (?,?,?,?)', cfgId, slot, partId, piece.id);
        db.run('INSERT INTO current_configurations(beyblade_id, slot, piece_id) VALUES (?,?,?)', beyId, slot, piece.id);
        const partName = db.get<any>('SELECT name FROM catalog_parts WHERE id = ?', partId)!.name;
        created.push({ slot, ...piece, partName });
        pieceCodes.push(piece.code);
      }
      const cfgTxt = formatConfig(Object.fromEntries(created.map((c) => [c.slot, c.partName])));
      logEvent(db, {
        action: 'beyblade_added',
        entityType: 'beyblade',
        entityId: beyId,
        beybladeId: beyId,
        beybladeName: bname,
        summary: tc("{0} registrado (pack \"{1}\"). Montaje original: {2}", bname, name, cfgTxt),
        pieces: created.map((c) => ({ id: c.id, code: c.code, name: c.partName })),
        after: Object.fromEntries(created.map((c) => [c.slot, `${c.partName} [${c.code}]`])),
      });
      if (!b.catalogBeybladeId) catalogBeysToLink.push({ beyId, parts: b.parts });
    }

    const extras: { id: number; code: string; name: string }[] = [];
    for (const e of input.extraParts ?? []) {
      if (!e.partId) continue;
      const qty = Math.max(1, Math.min(50, e.quantity ?? 1));
      const partName = db.get<any>('SELECT name FROM catalog_parts WHERE id = ?', e.partId)?.name;
      assert(partName, 'not_found', tc("Pieza adicional no encontrada en el catálogo"));
      for (let i = 0; i < qty; i++) {
        const p = createPieceRow(db, { partId: e.partId, brandId: input.brandId, color: e.color, originPackId: packId, acquiredDate: input.purchaseDate });
        extras.push({ ...p, name: partName });
        pieceCodes.push(p.code);
      }
    }

    logEvent(db, {
      action: 'pack_added',
      entityType: 'pack',
      entityId: packId,
      summary: tc("Pack añadido: {0} ({1}{2}) — {3} Beyblade(s), {4} pieza(s)", name, BRAND_NAME[input.brandId] ?? '', input.productCode ? ' · ' + input.productCode : '', beybladeIds.length, pieceCodes.length),
      pieces: [...extras],
    });
    if (extras.length) {
      logEvent(db, {
        action: 'piece_added',
        entityType: 'pack',
        entityId: packId,
        summary: tc("Piezas adicionales del pack {0}: {1}", name, extras.map((e) => `${e.name} [${e.code}]`).join(', ')),
        pieces: extras,
      });
    }
    return { packId, beybladeIds, pieceCodes };
  });
}

// ------------------------------------------------------------------ Consultas

export interface BeybladeFilter {
  brandId?: number;
  series?: string;
  productType?: string;
  partId?: number;
  bladePartId?: number;
  ratchetPartId?: number;
  bitPartId?: number;
  dateFrom?: string;
  dateTo?: string;
  packStatus?: string;
  status?: string;
  favorite?: boolean;
  modifiedOnly?: boolean;
  tagId?: number;
  search?: string;
  sort?: 'name' | 'date' | 'brand' | 'type' | 'purchase';
}

function beySelect() {
  return `SELECT b.*, pk.name pack_name, pk.product_code, pk.product_type, pk.series, pk.purchase_date, pk.status pack_status, pk.price_cents,
    cb.image_id cat_image_id, cb.image_url cat_image_url, cb.system cat_system, cb.bey_type
    FROM collection_beyblades b
    LEFT JOIN collection_packs pk ON pk.id = b.pack_id
    LEFT JOIN catalog_beyblades cb ON cb.id = b.catalog_beyblade_id`;
}

function tagsFor(db: Db, type: string, id: number) {
  return db.all<any>('SELECT t.id, t.name, t.color FROM entity_tags et JOIN tags t ON t.id = et.tag_id WHERE et.entity_type = ? AND et.entity_id = ? ORDER BY t.name', type, id);
}

function mapBeySummary(db: Db, r: any) {
  const cur = currentConfig(db, r.id);
  const cmp = compareConfigs(db, r.id);
  return {
    id: r.id as number,
    name: r.name as string,
    brandId: r.brand_id as number,
    status: r.status as string,
    favorite: !!r.favorite,
    notes: r.notes as string | null,
    imageId: (r.image_id ?? r.cat_image_id ?? null) as number | null,
    ownImage: !!r.image_id,
    imageUrl: r.cat_image_url as string | null,
    packId: r.pack_id as number | null,
    packName: r.pack_name as string | null,
    productCode: r.product_code as string | null,
    productType: r.product_type as string | null,
    series: r.series as string | null,
    purchaseDate: r.purchase_date as string | null,
    packStatus: r.pack_status as string | null,
    system: r.cat_system as string | null,
    beyType: r.bey_type as string | null,
    catalogBeybladeId: r.catalog_beyblade_id as number | null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    current: cur,
    currentText: configText(cur),
    isOriginal: cmp.identical,
    hasOriginal: cmp.hasOriginal,
    changedSlots: cmp.slots.filter((s) => s.status !== 'same').map((s) => s.slot),
    tags: tagsFor(db, 'beyblade', r.id),
  };
}
export type BeybladeSummary = ReturnType<typeof mapBeySummary>;

export function listBeyblades(db: Db, f: BeybladeFilter = {}): BeybladeSummary[] {
  const where: string[] = [];
  const params: any[] = [];
  if (f.brandId) where.push('b.brand_id = ?'), params.push(f.brandId);
  if (f.series) where.push('pk.series = ?'), params.push(f.series);
  if (f.productType) where.push('pk.product_type = ?'), params.push(f.productType);
  if (f.status) where.push('b.status = ?'), params.push(f.status);
  else where.push(`b.status = 'active'`);
  if (f.packStatus) where.push('pk.status = ?'), params.push(f.packStatus);
  if (f.favorite) where.push('b.favorite = 1');
  if (f.dateFrom) where.push('COALESCE(pk.purchase_date, substr(b.created_at,1,10)) >= ?'), params.push(f.dateFrom);
  if (f.dateTo) where.push('COALESCE(pk.purchase_date, substr(b.created_at,1,10)) <= ?'), params.push(f.dateTo);
  if (f.tagId) where.push(`EXISTS (SELECT 1 FROM entity_tags et WHERE et.entity_type='beyblade' AND et.entity_id=b.id AND et.tag_id=?)`), params.push(f.tagId);
  for (const pid of [f.partId, f.bladePartId, f.ratchetPartId, f.bitPartId]) {
    if (!pid) continue;
    where.push(`(EXISTS (SELECT 1 FROM current_configurations cc JOIN physical_pieces pp ON pp.id = cc.piece_id WHERE cc.beyblade_id = b.id AND pp.part_id = ?)
      OR EXISTS (SELECT 1 FROM original_configurations oc JOIN original_configuration_components occ ON occ.config_id = oc.id WHERE oc.beyblade_id = b.id AND occ.part_id = ?))`);
    params.push(pid, pid);
  }
  if (f.search) {
    const n = normLike(f.search);
    where.push(`(vnorm(b.name) LIKE ? OR vnorm(pk.name) LIKE ? OR vnorm(pk.product_code) LIKE ? OR EXISTS (
      SELECT 1 FROM current_configurations cc JOIN physical_pieces pp ON pp.id = cc.piece_id JOIN catalog_parts p ON p.id = pp.part_id
      WHERE cc.beyblade_id = b.id AND (vnorm(p.name) LIKE ? OR lower(p.abbreviation) = lower(?) OR vnorm(pp.code) LIKE ?)))`);
    params.push(n, n, n, n, f.search.trim(), n);
  }
  const order: Record<string, string> = {
    name: 'b.name COLLATE NOCASE',
    date: 'b.created_at DESC',
    brand: 'b.brand_id, b.name COLLATE NOCASE',
    type: 'pk.product_type, b.name COLLATE NOCASE',
    purchase: 'pk.purchase_date IS NULL, pk.purchase_date DESC, b.created_at DESC',
  };
  const rows = db.all<any>(`${beySelect()} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order[f.sort ?? 'date']}`, ...params);
  let out = rows.map((r) => mapBeySummary(db, r));
  if (f.modifiedOnly) out = out.filter((b) => !b.isOriginal);
  return out;
}

export function getBeyblade(db: Db, id: number) {
  const r = db.get<any>(`${beySelect()} WHERE b.id = ?`, id);
  assert(r, 'not_found', tc("Beyblade no encontrado"));
  return {
    ...mapBeySummary(db, r),
    original: latestOriginal(db, id),
    originalVersions: originalVersions(db, id),
    comparison: compareConfigs(db, id),
    pieces: listPieces(db, { includeGone: true }).filter((p) => p.originBeybladeId === id || p.mountedBeybladeId === id),
  };
}

export function updateBeyblade(db: Db, id: number, u: { name?: string; notes?: string | null; favorite?: boolean; status?: 'active' | 'archived' }) {
  const cur = db.get<any>('SELECT * FROM collection_beyblades WHERE id = ?', id);
  assert(cur, 'not_found', tc("Beyblade no encontrado"));
  const name = u.name !== undefined ? cleanStr(u.name) : cur.name;
  assert(name, 'invalid', tc("El nombre es obligatorio"));
  db.tx(() => {
    db.run(
      'UPDATE collection_beyblades SET name=?, notes=?, favorite=?, status=?, updated_at=? WHERE id=?',
      name,
      u.notes !== undefined ? cleanStr(u.notes) : cur.notes,
      u.favorite !== undefined ? (u.favorite ? 1 : 0) : cur.favorite,
      u.status ?? cur.status,
      nowIso(),
      id,
    );
    if (u.name !== undefined || u.status !== undefined || u.notes !== undefined) {
      logEvent(db, {
        action: 'beyblade_updated',
        entityType: 'beyblade',
        entityId: id,
        beybladeId: id,
        beybladeName: name,
        summary: tc("Datos de {0} modificados", name),
        before: { name: cur.name, status: cur.status, notes: cur.notes },
        after: { name, status: u.status ?? cur.status, notes: u.notes !== undefined ? u.notes : cur.notes },
      });
    }
  });
}

/**
 * Corrige un error en el montaje original SIN sobrescribirlo: crea una nueva versión.
 * Las versiones anteriores se conservan íntegras.
 */
export function correctOriginal(db: Db, beyId: number, parts: Partial<Record<Slot, { partId: number; pieceId?: number | null }>>, note: string) {
  const n = cleanStr(note);
  assert(n, 'invalid', tc("Explica el motivo de la corrección"));
  const bey = db.get<any>('SELECT name FROM collection_beyblades WHERE id = ?', beyId);
  assert(bey, 'not_found', tc("Beyblade no encontrado"));
  return db.tx(() => {
    const prev = latestOriginal(db, beyId);
    const version = (prev?.version ?? 0) + 1;
    const cfgId = db.insert('INSERT INTO original_configurations(beyblade_id, version, note) VALUES (?,?,?)', beyId, version, n);
    const entries = Object.entries(parts).filter(([, v]) => v && v.partId) as [Slot, { partId: number; pieceId?: number | null }][];
    assert(entries.length, 'invalid', tc("El montaje original debe tener al menos una pieza"));
    for (const [slot, v] of entries) {
      checkPartKind(db, v.partId, slot);
      if (v.pieceId) {
        const pp = db.get<any>('SELECT part_id FROM physical_pieces WHERE id = ?', v.pieceId);
        assert(pp && pp.part_id === v.partId, 'invalid', tc("La unidad física no corresponde a la pieza indicada"));
      }
      db.run('INSERT INTO original_configuration_components(config_id, slot, part_id, piece_id) VALUES (?,?,?,?)', cfgId, slot, v.partId, v.pieceId ?? null);
    }
    const after = latestOriginal(db, beyId)!;
    logEvent(db, {
      action: 'original_corrected',
      entityType: 'beyblade',
      entityId: beyId,
      beybladeId: beyId,
      beybladeName: bey.name,
      summary: tc("Montaje original de {0} corregido (versión {1}): {2}", bey.name, version, n),
      before: prev ? Object.fromEntries(prev.components.map((c) => [c.slot, `${c.partName}${c.code ? ' [' + c.code + ']' : ''}`])) : null,
      after: Object.fromEntries(after.components.map((c) => [c.slot, `${c.partName}${c.code ? ' [' + c.code + ']' : ''}`])),
    });
    return { version };
  });
}

/**
 * Elimina un Beyblade registrado por error. Sus piezas de origen se eliminan sólo si se pide y
 * no están montadas en otro Beyblade; si no, quedan en el inventario como piezas sueltas.
 */
export function deleteBeyblade(db: Db, id: number, opts: { deletePieces?: boolean } = {}) {
  const bey = db.get<any>('SELECT * FROM collection_beyblades WHERE id = ?', id);
  assert(bey, 'not_found', tc("Beyblade no encontrado"));
  return db.tx(() => {
    const cur = currentConfig(db, id);
    db.run('DELETE FROM current_configurations WHERE beyblade_id = ?', id);
    db.run(`INSERT OR IGNORE INTO _guard(key) VALUES ('allow_original_delete')`);
    try {
      db.run('DELETE FROM original_configuration_components WHERE config_id IN (SELECT id FROM original_configurations WHERE beyblade_id = ?)', id);
      db.run('DELETE FROM original_configurations WHERE beyblade_id = ?', id);
    } finally {
      db.run(`DELETE FROM _guard WHERE key = 'allow_original_delete'`);
    }
    const deleted: string[] = [];
    const kept: string[] = [];
    if (opts.deletePieces) {
      const pieces = db.all<any>('SELECT id, code FROM physical_pieces WHERE origin_beyblade_id = ?', id);
      for (const p of pieces) {
        const mounted = db.get('SELECT 1 FROM current_configurations WHERE piece_id = ?', p.id);
        const inOtherOriginal = db.get('SELECT 1 FROM original_configuration_components WHERE piece_id = ?', p.id);
        if (mounted || inOtherOriginal) {
          kept.push(p.code);
          continue;
        }
        db.run('DELETE FROM reservations WHERE piece_id = ?', p.id);
        db.run('UPDATE build_components SET piece_id = NULL WHERE piece_id = ?', p.id);
        db.run('DELETE FROM physical_pieces WHERE id = ?', p.id);
        deleted.push(p.code);
      }
    }
    db.run('DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?', 'beyblade', id);
    db.run('DELETE FROM collection_beyblades WHERE id = ?', id);
    logEvent(db, {
      action: 'beyblade_deleted',
      entityType: 'beyblade',
      entityId: id,
      beybladeId: id,
      beybladeName: bey.name,
      summary: tc("{0} eliminado de la colección.{1}{2}{3}", bey.name, deleted.length ? tc(" Piezas eliminadas: ") + deleted.join(', ') + '.' : '', cur.length && !opts.deletePieces ? tc(" Sus piezas quedan libres en el inventario.") : '', kept.length ? tc(" Piezas conservadas (en uso): ") + kept.join(', ') + '.' : ''),
      before: Object.fromEntries(cur.map((c) => [c.slot, `${c.partName} [${c.code}]`])),
    });
    return { deleted, kept };
  });
}

// ------------------------------------------------------------------ Packs

export interface PackFilter {
  brandId?: number;
  productType?: string;
  status?: string;
  series?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  favorite?: boolean;
  sort?: 'name' | 'date' | 'brand' | 'type' | 'purchase';
}

function mapPack(db: Db, r: any) {
  return {
    id: r.id as number,
    catalogProductId: r.catalog_product_id as number | null,
    name: r.name as string,
    brandId: r.brand_id as number,
    productCode: r.product_code as string | null,
    reference: r.reference as string | null,
    series: r.series as string | null,
    productType: r.product_type as string,
    purchaseDate: r.purchase_date as string | null,
    priceCents: r.price_cents as number | null,
    currency: r.currency as string,
    store: r.store as string | null,
    region: r.region as string | null,
    status: r.status as string,
    estimatedValueCents: r.estimated_value_cents as number | null,
    favorite: !!r.favorite,
    notes: r.notes as string | null,
    imageId: (r.image_id ?? r.cat_image_id ?? null) as number | null,
    ownImage: !!r.image_id,
    imageUrl: r.cat_image_url as string | null,
    createdAt: r.created_at as string,
    beybladeCount: Number(r.bey_count ?? 0),
    pieceCount: Number(r.piece_count ?? 0),
    tags: tagsFor(db, 'pack', r.id),
  };
}
export type PackSummary = ReturnType<typeof mapPack>;

const PACK_SELECT = `SELECT pk.*, cp.image_id cat_image_id, cp.image_url cat_image_url,
  (SELECT COUNT(*) FROM collection_beyblades b WHERE b.pack_id = pk.id) bey_count,
  (SELECT COUNT(*) FROM physical_pieces pp WHERE pp.origin_pack_id = pk.id) piece_count
  FROM collection_packs pk LEFT JOIN catalog_products cp ON cp.id = pk.catalog_product_id`;

export function listPacks(db: Db, f: PackFilter = {}): PackSummary[] {
  const where: string[] = [];
  const params: any[] = [];
  if (f.brandId) where.push('pk.brand_id = ?'), params.push(f.brandId);
  if (f.productType) where.push('pk.product_type = ?'), params.push(f.productType);
  if (f.status) where.push('pk.status = ?'), params.push(f.status);
  if (f.series) where.push('pk.series = ?'), params.push(f.series);
  if (f.favorite) where.push('pk.favorite = 1');
  if (f.dateFrom) where.push('COALESCE(pk.purchase_date, substr(pk.created_at,1,10)) >= ?'), params.push(f.dateFrom);
  if (f.dateTo) where.push('COALESCE(pk.purchase_date, substr(pk.created_at,1,10)) <= ?'), params.push(f.dateTo);
  if (f.search) {
    const n = normLike(f.search);
    where.push('(vnorm(pk.name) LIKE ? OR vnorm(pk.product_code) LIKE ? OR vnorm(pk.reference) LIKE ? OR vnorm(pk.store) LIKE ? OR EXISTS (SELECT 1 FROM collection_beyblades b WHERE b.pack_id = pk.id AND vnorm(b.name) LIKE ?))');
    params.push(n, n, n, n, n);
  }
  const order: Record<string, string> = {
    name: 'pk.name COLLATE NOCASE',
    date: 'pk.created_at DESC',
    brand: 'pk.brand_id, pk.name COLLATE NOCASE',
    type: 'pk.product_type, pk.name COLLATE NOCASE',
    purchase: 'pk.purchase_date IS NULL, pk.purchase_date DESC, pk.created_at DESC',
  };
  return db.all<any>(`${PACK_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order[f.sort ?? 'date']}`, ...params).map((r) => mapPack(db, r));
}

export function getPack(db: Db, id: number) {
  const r = db.get<any>(`${PACK_SELECT} WHERE pk.id = ?`, id);
  assert(r, 'not_found', tc("Pack no encontrado"));
  const beyblades = listBeyblades(db, { status: undefined }).filter((b) => b.packId === id);
  const archived = listBeyblades(db, { status: 'archived' }).filter((b) => b.packId === id);
  const pieces = listPieces(db, { packId: id, includeGone: true });
  return { pack: mapPack(db, r), beyblades: [...beyblades, ...archived], pieces, extraPieces: pieces.filter((p) => !p.originBeybladeId) };
}

export interface PackUpdate {
  name?: string;
  brandId?: number;
  productCode?: string | null;
  reference?: string | null;
  series?: string | null;
  productType?: string;
  purchaseDate?: string | null;
  priceCents?: number | null;
  currency?: string;
  store?: string | null;
  region?: string | null;
  status?: string;
  estimatedValueCents?: number | null;
  favorite?: boolean;
  notes?: string | null;
}

export function updatePack(db: Db, id: number, u: PackUpdate, opts: { cascadePieceStatus?: boolean } = {}) {
  const cur = db.get<any>('SELECT * FROM collection_packs WHERE id = ?', id);
  assert(cur, 'not_found', tc("Pack no encontrado"));
  const pick = <K extends keyof PackUpdate>(k: K, col: string) => (u[k] !== undefined ? (typeof u[k] === 'string' ? cleanStr(u[k] as string) : u[k]) : cur[col]);
  const name = pick('name', 'name');
  assert(name, 'invalid', tc("El nombre del pack es obligatorio"));
  db.tx(() => {
    db.run(
      `UPDATE collection_packs SET name=?, brand_id=?, product_code=?, reference=?, series=?, product_type=?, purchase_date=?, price_cents=?, currency=?, store=?, region=?, status=?, estimated_value_cents=?, favorite=?, notes=?, updated_at=? WHERE id=?`,
      name,
      pick('brandId', 'brand_id'),
      pick('productCode', 'product_code'),
      pick('reference', 'reference'),
      pick('series', 'series'),
      pick('productType', 'product_type'),
      pick('purchaseDate', 'purchase_date'),
      pick('priceCents', 'price_cents'),
      pick('currency', 'currency'),
      pick('store', 'store'),
      pick('region', 'region'),
      pick('status', 'status'),
      pick('estimatedValueCents', 'estimated_value_cents'),
      u.favorite !== undefined ? (u.favorite ? 1 : 0) : cur.favorite,
      pick('notes', 'notes'),
      nowIso(),
      id,
    );
    const onlyFavorite = Object.keys(u).every((k) => k === 'favorite');
    if (!onlyFavorite) {
      logEvent(db, {
        action: 'pack_updated',
        entityType: 'pack',
        entityId: id,
        summary: tc("Pack \"{0}\" modificado{1}", name, u.status && u.status !== cur.status ? tc(" (estado: {0})", u.status) : ''),
        before: { name: cur.name, status: cur.status, price_cents: cur.price_cents, purchase_date: cur.purchase_date },
        after: { name, status: u.status ?? cur.status, price_cents: u.priceCents ?? cur.price_cents, purchase_date: u.purchaseDate ?? cur.purchase_date },
      });
    }
  });
}

export function deletePack(db: Db, id: number, opts: { deletePieces?: boolean } = {}) {
  const pack = db.get<any>('SELECT * FROM collection_packs WHERE id = ?', id);
  assert(pack, 'not_found', tc("Pack no encontrado"));
  return db.tx(() => {
    const beys = db.all<any>('SELECT id FROM collection_beyblades WHERE pack_id = ?', id);
    const res = { deleted: [] as string[], kept: [] as string[] };
    for (const b of beys) {
      const r = deleteBeyblade(db, b.id, opts);
      res.deleted.push(...r.deleted);
      res.kept.push(...r.kept);
    }
    if (opts.deletePieces) {
      for (const p of db.all<any>('SELECT id, code FROM physical_pieces WHERE origin_pack_id = ?', id)) {
        if (db.get('SELECT 1 FROM current_configurations WHERE piece_id = ?', p.id) || db.get('SELECT 1 FROM original_configuration_components WHERE piece_id = ?', p.id)) {
          if (!res.kept.includes(p.code)) res.kept.push(p.code);
          continue;
        }
        db.run('DELETE FROM reservations WHERE piece_id = ?', p.id);
        db.run('UPDATE build_components SET piece_id = NULL WHERE piece_id = ?', p.id);
        db.run('DELETE FROM physical_pieces WHERE id = ?', p.id);
        res.deleted.push(p.code);
      }
    }
    db.run('DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?', 'pack', id);
    db.run('DELETE FROM collection_packs WHERE id = ?', id);
    logEvent(db, {
      action: 'pack_deleted',
      entityType: 'pack',
      entityId: id,
      summary: tc("Pack \"{0}\" eliminado.{1}{2}", pack.name, res.deleted.length ? tc(" Piezas eliminadas: ") + res.deleted.join(', ') + '.' : tc(" Las piezas se conservan en el inventario."), res.kept.length ? tc(" Conservadas por estar en uso: ") + res.kept.join(', ') + '.' : ''),
    });
    return res;
  });
}

/** Añade un Beyblade nuevo (con su montaje original) a un pack ya registrado. */
export function addBeybladeToPack(db: Db, packId: number, b: RegisterBeybladeInput) {
  const pack = db.get<any>('SELECT * FROM collection_packs WHERE id = ?', packId);
  assert(pack, 'not_found', tc("Pack no encontrado"));
  return db.tx(() => {
    const name = cleanStr(b.name);
    assert(name, 'invalid', tc("El nombre es obligatorio"));
    const slots = Object.entries(b.parts).filter(([, pid]) => !!pid) as [Slot, number][];
    assert(slots.length, 'invalid', tc("Indica al menos una pieza"));
    const beyId = db.insert('INSERT INTO collection_beyblades(pack_id, catalog_beyblade_id, name, brand_id, notes) VALUES (?,?,?,?,?)', packId, b.catalogBeybladeId ?? null, name, pack.brand_id, cleanStr(b.notes));
    const cfgId = db.insert('INSERT INTO original_configurations(beyblade_id, version, note) VALUES (?,1,?)', beyId, 'Registro inicial');
    const created: any[] = [];
    for (const [slot, partId] of slots) {
      checkPartKind(db, partId, slot);
      const p = createPieceRow(db, { partId, brandId: pack.brand_id, color: b.colors?.[slot], originPackId: packId, originBeybladeId: beyId, acquiredDate: pack.purchase_date });
      db.run('INSERT INTO original_configuration_components(config_id, slot, part_id, piece_id) VALUES (?,?,?,?)', cfgId, slot, partId, p.id);
      db.run('INSERT INTO current_configurations(beyblade_id, slot, piece_id) VALUES (?,?,?)', beyId, slot, p.id);
      created.push({ slot, ...p, name: db.get<any>('SELECT name FROM catalog_parts WHERE id = ?', partId)!.name });
    }
    logEvent(db, {
      action: 'beyblade_added',
      entityType: 'beyblade',
      entityId: beyId,
      beybladeId: beyId,
      beybladeName: name,
      summary: tc("{0} añadido al pack \"{1}\". Montaje original: {2}", name, pack.name, created.map((c) => c.name).join(' / ')),
      pieces: created.map((c) => ({ id: c.id, code: c.code, name: c.name })),
      after: Object.fromEntries(created.map((c) => [c.slot, `${c.name} [${c.code}]`])),
    });
    return beyId;
  });
}

export function seriesList(db: Db): string[] {
  return db.all<any>(`SELECT DISTINCT series FROM collection_packs WHERE series IS NOT NULL AND series <> '' ORDER BY series`).map((r) => r.series);
}

