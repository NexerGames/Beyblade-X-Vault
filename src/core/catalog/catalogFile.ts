/**
 * Importación/exportación de catálogos mediante archivos (JSON documentado y CSV).
 * Permite actualizar el catálogo sin modificar el código aunque una fuente deje de funcionar.
 */
import type { Db } from '../db';
import { PART_KINDS, PRODUCT_TYPES, SLOTS, type PartKind, type ProductType, type Slot } from '../../shared/constants';
import { slugify } from '../util';
import type { BeybladeRecord, CatalogFile, PartRecord, ProductRecord, SourceResult } from './records';
import { emptyResult } from './records';
import { productUid } from '../sync/fandom';

export interface ValidationIssue {
  path: string;
  message: string;
}

const BRANDS = ['takara_tomy', 'hasbro', 'other'];

export function validateCatalogFile(data: any): { file: CatalogFile | null; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  if (!data || typeof data !== 'object') return { file: null, issues: [{ path: '$', message: 'El contenido no es un objeto JSON' }] };
  if (data.format !== 'beyblade-x-vault-catalog') issues.push({ path: 'format', message: 'Debe ser "beyblade-x-vault-catalog"' });
  if (data.version !== 1) issues.push({ path: 'version', message: 'Versión de formato no soportada (se espera 1)' });
  const parts: PartRecord[] = [];
  const beys: BeybladeRecord[] = [];
  const products: ProductRecord[] = [];
  const partUids = new Set<string>();
  const beyUids = new Set<string>();

  (Array.isArray(data.parts) ? data.parts : []).forEach((p: any, i: number) => {
    const path = `parts[${i}]`;
    if (!p?.name || typeof p.name !== 'string') return issues.push({ path, message: 'Falta "name"' });
    if (!PART_KINDS.includes(p.kind)) return issues.push({ path, message: `"kind" no válido (${p.kind}). Valores: ${PART_KINDS.join(', ')}` });
    const uid = typeof p.uid === 'string' && p.uid ? p.uid : `${p.kind}:${slugify(p.name)}`;
    partUids.add(uid);
    parts.push({ ...p, uid, aliases: Array.isArray(p.aliases) ? p.aliases.map(String) : [] });
  });
  (Array.isArray(data.beyblades) ? data.beyblades : []).forEach((b: any, i: number) => {
    const path = `beyblades[${i}]`;
    if (!b?.name || typeof b.name !== 'string') return issues.push({ path, message: 'Falta "name"' });
    const partsMap: Partial<Record<Slot, string>> = {};
    for (const [slot, ref] of Object.entries(b.parts ?? {})) {
      if (!SLOTS.includes(slot as Slot)) {
        issues.push({ path: `${path}.parts.${slot}`, message: 'Ranura desconocida' });
        continue;
      }
      if (typeof ref !== 'string' || !ref) continue;
      // Se admite uid ("bit:ball") o nombre ("Ball")
      const uid = ref.includes(':') ? ref : `${slot}:${slugify(ref)}`;
      if (!ref.includes(':') && !partUids.has(uid)) {
        parts.push({ uid, kind: slot as PartKind, name: ref, incomplete: true });
        partUids.add(uid);
      }
      partsMap[slot as Slot] = uid;
    }
    const uid = typeof b.uid === 'string' && b.uid ? b.uid : `bey:${slugify(b.name)}`;
    beyUids.add(uid);
    beys.push({ ...b, uid, parts: partsMap });
  });
  (Array.isArray(data.products) ? data.products : []).forEach((p: any, i: number) => {
    const path = `products[${i}]`;
    if (!p?.name || typeof p.name !== 'string') return issues.push({ path, message: 'Falta "name"' });
    const brand = BRANDS.includes(p.brand) ? p.brand : null;
    if (!brand) return issues.push({ path, message: `"brand" debe ser ${BRANDS.join(' | ')}` });
    if (p.productType && !PRODUCT_TYPES.includes(p.productType)) issues.push({ path, message: `"productType" no válido (${p.productType})` });
    const contents = (Array.isArray(p.contents) ? p.contents : [])
      .map((c: any) => {
        if (c?.beyblade) {
          const uid = String(c.beyblade).startsWith('bey:') ? String(c.beyblade) : `bey:${slugify(String(c.beyblade))}`;
          if (!beyUids.has(uid)) issues.push({ path: `${path}.contents`, message: `Beyblade "${c.beyblade}" no definido en "beyblades" (se buscará en el catálogo local)` });
          return { beyblade: uid, quantity: Number(c.quantity) || 1, variant: c.variant ?? null, random: !!c.random };
        }
        if (c?.part) return { part: String(c.part), quantity: Number(c.quantity) || 1 };
        return null;
      })
      .filter(Boolean);
    const uid = typeof p.uid === 'string' && p.uid ? p.uid : productUid(brand, p.code ?? null, p.name);
    products.push({ ...p, uid, brand, productType: PRODUCT_TYPES.includes(p.productType) ? p.productType : 'other', contents });
  });
  const fatal = issues.some((x) => x.path === 'format' || x.path === '$');
  return {
    file: fatal ? null : { format: 'beyblade-x-vault-catalog', version: 1, source: data.source, generatedAt: data.generatedAt, parts, beyblades: beys, products },
    issues,
  };
}

export function fileToResult(file: CatalogFile): SourceResult {
  const r = emptyResult();
  r.parts = file.parts ?? [];
  r.beyblades = file.beyblades ?? [];
  r.products = file.products ?? [];
  return r;
}

// ------------------------------------------------------------------ CSV

/** Parser CSV (RFC 4180) con detección de separador ; o , */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, '');
  const firstLine = t.split(/\r?\n/)[0] ?? '';
  const sep = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') q = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const HEADER_ALIASES: Record<string, string[]> = {
  brand: ['marca', 'brand'],
  code: ['codigo', 'código', 'code', 'product_code'],
  product: ['producto', 'pack', 'product', 'product_name'],
  productType: ['tipo_producto', 'tipo', 'product_type', 'type'],
  releaseDate: ['fecha_lanzamiento', 'lanzamiento', 'release_date'],
  region: ['region', 'región'],
  beyblade: ['beyblade', 'nombre_beyblade'],
  westernName: ['nombre_hasbro', 'western_name'],
  variant: ['variante', 'variant'],
  image: ['imagen', 'image', 'image_url'],
  notes: ['notas', 'notes'],
  price: ['precio', 'price'],
};

const TYPE_ALIASES: Record<string, ProductType> = {
  starter: 'starter',
  'starter pack': 'starter',
  booster: 'booster',
  'booster pack': 'booster',
  'random booster': 'random_booster',
  random_booster: 'random_booster',
  multipack: 'multipack',
  'dual pack': 'dual_pack',
  dual_pack: 'dual_pack',
  'deck set': 'deck_set',
  deck_set: 'deck_set',
  'battle set': 'battle_set',
  battle_set: 'battle_set',
  'set de batalla': 'battle_set',
  individual: 'single',
  single: 'single',
};

const BRAND_ALIASES: Record<string, 'takara_tomy' | 'hasbro' | 'other'> = {
  'takara tomy': 'takara_tomy',
  takaratomy: 'takara_tomy',
  takara_tomy: 'takara_tomy',
  tt: 'takara_tomy',
  hasbro: 'hasbro',
};

/**
 * CSV de catálogo: una fila por Beyblade incluido en un producto.
 * Columnas: marca; codigo; producto; tipo_producto; fecha_lanzamiento; region; beyblade; nombre_hasbro;
 * blade; ratchet; bit; lock_chip; main_blade; assist_blade; over_blade; metal_blade; ratchet_blade; ratchet_bit;
 * variante; imagen; precio; notas
 */
export function csvToCatalog(text: string): { file: CatalogFile | null; issues: ValidationIssue[] } {
  const rows = parseCsv(text);
  if (rows.length < 2) return { file: null, issues: [{ path: 'csv', message: 'El CSV no tiene filas de datos' }] };
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (key: string) => {
    const names = HEADER_ALIASES[key] ?? [key];
    return header.findIndex((h) => names.includes(h));
  };
  const slotCol = Object.fromEntries(SLOTS.map((s) => [s, header.indexOf(s)])) as Record<Slot, number>;
  const issues: ValidationIssue[] = [];
  if (col('product') < 0) issues.push({ path: 'csv', message: 'Falta la columna "producto"' });
  if (col('brand') < 0) issues.push({ path: 'csv', message: 'Falta la columna "marca"' });
  if (issues.length) return { file: null, issues };

  const parts = new Map<string, any>();
  const beys = new Map<string, any>();
  const products = new Map<string, any>();
  rows.slice(1).forEach((r, i) => {
    const get = (k: string) => (col(k) >= 0 ? (r[col(k)] ?? '').trim() : '');
    const brand = BRAND_ALIASES[get('brand').toLowerCase()] ?? 'other';
    const productName = get('product');
    if (!productName) {
      issues.push({ path: `fila ${i + 2}`, message: 'Falta el nombre del producto' });
      return;
    }
    const code = get('code') || null;
    const puid = productUid(brand, code, productName);
    let p = products.get(puid);
    if (!p) {
      p = {
        uid: puid,
        brand,
        code,
        name: productName,
        productType: TYPE_ALIASES[get('productType').toLowerCase()] ?? 'other',
        releaseDate: get('releaseDate') || null,
        region: get('region') || null,
        imageUrl: get('image') || null,
        priceText: get('price') || null,
        contents: [],
      };
      products.set(puid, p);
    }
    const beyName = get('beyblade');
    const partsMap: Record<string, string> = {};
    for (const s of SLOTS) {
      const v = slotCol[s] >= 0 ? (r[slotCol[s]] ?? '').trim() : '';
      if (!v) continue;
      const uid = `${s}:${slugify(v)}`;
      partsMap[s] = uid;
      if (!parts.has(uid)) parts.set(uid, { uid, kind: s, name: v });
    }
    if (beyName) {
      const buid = `bey:${slugify(beyName)}`;
      if (!beys.has(buid)) beys.set(buid, { uid: buid, name: beyName, westernName: get('westernName') || null, parts: partsMap, incomplete: Object.keys(partsMap).length < 2 });
      const variant = get('variant') || null;
      p.contents.push({ beyblade: buid, variant, random: !!variant });
    } else {
      for (const uid of Object.values(partsMap)) p.contents.push({ part: uid });
    }
  });
  for (const p of products.values()) p.incomplete = !p.code || p.contents.length === 0;
  return {
    file: { format: 'beyblade-x-vault-catalog', version: 1, parts: [...parts.values()], beyblades: [...beys.values()], products: [...products.values()] },
    issues,
  };
}

/** Exporta el catálogo local completo en el formato documentado. */
export function exportCatalog(db: Db): CatalogFile & { mergedParts: { from: string; to: string }[] } {
  const brandCode = new Map(db.all<any>('SELECT id, code FROM brands').map((b) => [b.id, b.code]));
  const partUid = new Map<number, string>();
  const parts: PartRecord[] = db.all<any>('SELECT * FROM catalog_parts ORDER BY kind, name').map((p) => {
    partUid.set(p.id, p.uid);
    return {
      uid: p.uid,
      kind: p.kind,
      name: p.name,
      abbreviation: p.abbreviation,
      jpName: p.jp_name,
      westernName: p.western_name,
      aliases: (p.aliases ?? '').split('|').filter(Boolean),
      system: p.system,
      type: p.part_type,
      spin: p.spin,
      weightG: p.weight_g,
      description: p.description,
      stats: p.stats_json ? JSON.parse(p.stats_json) : null,
      firstProductCode: p.first_product_code,
      releaseJp: p.release_jp,
      releaseWest: p.release_west,
      imageUrl: p.image_url,
      sourceRef: p.source_ref,
      sourceUrl: p.source_url,
      incomplete: p.verification === 'pending',
    };
  });
  const beyUid = new Map<number, string>();
  const beyblades: BeybladeRecord[] = db.all<any>('SELECT * FROM catalog_beyblades ORDER BY name').map((b) => {
    beyUid.set(b.id, b.uid);
    const ps: Partial<Record<Slot, string>> = {};
    for (const r of db.all<any>('SELECT slot, part_id FROM catalog_beyblade_parts WHERE beyblade_id = ?', b.id)) ps[r.slot as Slot] = partUid.get(r.part_id)!;
    return {
      uid: b.uid,
      name: b.name,
      westernName: b.western_name,
      jpName: b.jp_name,
      system: b.system,
      type: b.bey_type,
      spin: b.spin,
      colorVariant: b.color_variant,
      description: b.description,
      imageUrl: b.image_url,
      parts: ps,
      sourceRef: b.source_ref,
      sourceUrl: b.source_url,
      incomplete: b.verification === 'pending',
    };
  });
  const products: ProductRecord[] = db.all<any>('SELECT * FROM catalog_products ORDER BY brand_id, product_code').map((p) => ({
    uid: p.uid,
    brand: (brandCode.get(p.brand_id) ?? 'other') as any,
    code: p.product_code,
    name: p.name,
    jpName: p.jp_name,
    productType: p.product_type,
    series: p.series,
    system: p.system,
    region: p.region,
    releaseDate: p.release_date,
    priceText: p.price_text,
    imageUrl: p.image_url,
    officialUrl: p.official_url,
    contents: db.all<any>('SELECT * FROM product_components WHERE product_id = ?', p.id).map((c) =>
      c.beyblade_id
        ? { beyblade: beyUid.get(c.beyblade_id)!, quantity: c.quantity, variant: c.variant_code, random: !!c.is_random }
        : { part: partUid.get(c.part_id)!, quantity: c.quantity },
    ),
    sourceRef: p.source_ref,
    sourceUrl: p.source_url,
    incomplete: p.verification === 'pending',
  }));
  const mergedParts = db.all<any>('SELECT from_uid, to_uid FROM part_merges ORDER BY from_uid').map((r) => ({ from: r.from_uid as string, to: r.to_uid as string }));
  return { format: 'beyblade-x-vault-catalog', version: 1, generatedAt: new Date().toISOString(), source: { key: 'export', name: 'Exportación de Beyblade X Vault' }, parts, beyblades, products, mergedParts };
}
