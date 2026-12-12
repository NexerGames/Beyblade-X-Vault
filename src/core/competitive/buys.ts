/**
 * "Mejores compras": ordena los productos del catálogo según cuánto aportan sus piezas
 * al meta competitivo actual.
 *
 * Es un CÁLCULO TRANSPARENTE de la aplicación, no una recomendación oficial:
 *  1. Presencia de cada pieza en el meta = top cuts de las combinaciones que la usan
 *     / total de combinaciones en el top 3 del periodo (datos de torneos WBO vía BEYWATCH.GG).
 *  2. Valor de un pack = suma de la presencia (en %) de sus piezas distintas
 *     (+30 % por cada copia repetida de una pieza útil).
 *  3. Opcional: las piezas que ya tienes valen sólo el 25 % (ya no te hacen tanta falta).
 *  4. Random Boosters: valor medio de sus variantes; se indica la mejor posible.
 * Cada producto devuelve el desglose pieza a pieza para poder comprobarlo.
 */
import type { Db } from '../db';
import { nowIso } from '../db';
import { VaultError, parseJson } from '../util';
import { tc } from '../i18n';
import type { PartKind } from '../../shared/constants';
import type { MetaPart, MetaPeriod } from './beywatch';
import { buildPartIndex, snapshotId } from './service';

export const OWNED_FACTOR = 0.25;
export const DUPLICATE_FACTOR = 0.3;
/** Presencia mínima (en %) para considerar una pieza "del meta". */
export const META_THRESHOLD = 1;

export interface PartMeta {
  partId: number;
  /** % de combinaciones del top 3 que usan la pieza. */
  share: number;
  topCuts: number;
  wins: number;
  bestCombos: string[];
}

/** Presencia de cada pieza del catálogo en las combinaciones del top 3 del periodo. */
export function partMetaShares(db: Db, period: MetaPeriod): { shares: Map<number, PartMeta>; comboSlots: number } {
  const sid = snapshotId(db, period);
  const shares = new Map<number, PartMeta>();
  if (!sid) return { shares, comboSlots: 0 };
  const scope = parseJson<any>(db.get<any>('SELECT scope_json FROM meta_snapshots WHERE id = ?', sid)?.scope_json, null);
  const combos = db.all<any>('SELECT display_name, parts_json, top_cuts, wins FROM meta_combos WHERE snapshot_id = ? ORDER BY top_cuts DESC', sid);
  const sumCuts = combos.reduce((n, c) => n + Number(c.top_cuts), 0);
  const comboSlots = Number(scope?.comboSlots) > 0 ? Number(scope.comboSlots) : sumCuts;
  const index = buildPartIndex(db);
  for (const c of combos) {
    const seen = new Set<number>();
    for (const p of parseJson<MetaPart[]>(c.parts_json, [])) {
      const m = index.find(p.slot, p);
      if (!m || seen.has(m.id)) continue;
      seen.add(m.id);
      let e = shares.get(m.id);
      if (!e) {
        e = { partId: m.id, share: 0, topCuts: 0, wins: 0, bestCombos: [] };
        shares.set(m.id, e);
      }
      e.topCuts += Number(c.top_cuts);
      e.wins += Number(c.wins);
      if (e.bestCombos.length < 3) e.bestCombos.push(c.display_name);
    }
  }
  for (const e of shares.values()) e.share = comboSlots ? (e.topCuts / comboSlots) * 100 : 0;
  return { shares, comboSlots };
}

export interface BuyPart {
  partId: number;
  name: string;
  kind: PartKind;
  abbreviation: string | null;
  imageId: number | null;
  imageUrl: string | null;
  copies: number;
  share: number;
  owned: number;
  contribution: number;
  isMeta: boolean;
  bestCombos: string[];
}

export interface BuyVariant {
  code: string | null;
  name: string;
  score: number;
  parts: BuyPart[];
}

export interface BuyRow {
  productId: number;
  name: string;
  jpName: string | null;
  code: string | null;
  brandId: number;
  productType: string;
  releaseDate: string | null;
  priceText: string | null;
  imageId: number | null;
  imageUrl: string | null;
  ownedPacks: number;
  isRandom: boolean;
  score: number;
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  metaParts: BuyPart[];
  newMetaParts: number;
  parts: BuyPart[];
  variants: BuyVariant[];
  bestVariant: BuyVariant | null;
  /** Precio que el usuario ha anotado (el de su tienda); null si no ha puesto ninguno. */
  myPrice: number | null;
  myCurrency: string | null;
  /** Puntos de meta por cada 10 unidades de moneda: score / precio × 10. */
  valuePer10: number | null;
  wished: boolean;
}

export interface BuyOptions {
  period?: MetaPeriod;
  considerOwned?: boolean;
  hideOwnedPacks?: boolean;
  brandId?: number;
  productType?: string;
  search?: string;
  limit?: number;
  onlyWishlist?: boolean;
  sort?: 'score' | 'value';
}

function scoreParts(parts: Map<number, BuyPart>, considerOwned: boolean): number {
  let s = 0;
  for (const p of parts.values()) {
    const ownedFactor = considerOwned && p.owned > 0 ? OWNED_FACTOR : 1;
    p.contribution = p.share * ownedFactor * (1 + DUPLICATE_FACTOR * (p.copies - 1));
    s += p.contribution;
  }
  return s;
}

export function bestBuys(db: Db, o: BuyOptions = {}) {
  const period = o.period ?? '90d';
  const considerOwned = o.considerOwned ?? true;
  const { shares, comboSlots } = partMetaShares(db, period);
  if (!comboSlots) return { period, comboSlots, rows: [] as BuyRow[], wishlist: wishlistSummary(db, [], considerOwned) };

  const partRows = new Map<number, any>(
    db
      .all<any>(
        `SELECT p.id, p.name, p.kind, p.abbreviation, p.image_id, p.image_url,
          (SELECT COUNT(*) FROM physical_pieces pp WHERE pp.part_id = p.id AND pp.status IN ('owned','damaged')) owned
         FROM catalog_parts p`,
      )
      .map((r) => [r.id, r]),
  );
  const beyParts = new Map<number, number[]>();
  for (const r of db.all<any>('SELECT beyblade_id, part_id FROM catalog_beyblade_parts')) {
    if (!beyParts.has(r.beyblade_id)) beyParts.set(r.beyblade_id, []);
    beyParts.get(r.beyblade_id)!.push(r.part_id);
  }
  const beyNames = new Map<number, string>(db.all<any>('SELECT id, name FROM catalog_beyblades').map((r) => [r.id, r.name]));

  const where: string[] = [];
  const params: any[] = [];
  if (o.brandId) where.push('pr.brand_id = ?'), params.push(o.brandId);
  if (o.productType) where.push('pr.product_type = ?'), params.push(o.productType);
  if (o.search) where.push('(pr.name LIKE ? OR pr.product_code LIKE ? OR pr.jp_name LIKE ?)'), params.push(`%${o.search}%`, `%${o.search}%`, `%${o.search}%`);
  if (o.onlyWishlist) where.push('w.product_id IS NOT NULL');
  const products = db.all<any>(
    `SELECT pr.*, (SELECT COUNT(*) FROM collection_packs cp WHERE cp.catalog_product_id = pr.id) owned_packs,
            pp.amount my_price, pp.currency my_currency, w.product_id IS NOT NULL wished
     FROM catalog_products pr
     LEFT JOIN product_prices pp ON pp.product_id = pr.id
     LEFT JOIN wishlist w ON w.product_id = pr.id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`,
    ...params,
  );
  const comps = new Map<number, any[]>();
  for (const c of db.all<any>('SELECT * FROM product_components')) {
    if (!comps.has(c.product_id)) comps.set(c.product_id, []);
    comps.get(c.product_id)!.push(c);
  }

  const makePart = (id: number, copies: number): BuyPart | null => {
    const r = partRows.get(id);
    if (!r) return null;
    const m = shares.get(id);
    const share = m?.share ?? 0;
    return {
      partId: id,
      name: r.name,
      kind: r.kind,
      abbreviation: r.abbreviation,
      imageId: r.image_id,
      imageUrl: r.image_url,
      copies,
      share,
      owned: Number(r.owned),
      contribution: 0,
      isMeta: share >= META_THRESHOLD,
      bestCombos: m?.bestCombos ?? [],
    };
  };
  const collect = (list: any[]): Map<number, BuyPart> => {
    const counts = new Map<number, number>();
    for (const c of list) {
      const ids = c.beyblade_id ? beyParts.get(c.beyblade_id) ?? [] : c.part_id ? [c.part_id] : [];
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + Number(c.quantity || 1));
    }
    const out = new Map<number, BuyPart>();
    for (const [id, n] of counts) {
      const p = makePart(id, n);
      if (p) out.set(id, p);
    }
    return out;
  };

  const rows: BuyRow[] = [];
  for (const pr of products) {
    const list = comps.get(pr.id) ?? [];
    if (!list.length) continue; // sin contenido conocido: no se puede valorar
    if (o.hideOwnedPacks && Number(pr.owned_packs) > 0) continue;
    const random = list.filter((c) => c.is_random || c.variant_code);
    const fixed = list.filter((c) => !(c.is_random || c.variant_code));
    let parts: Map<number, BuyPart>;
    let score: number;
    const variants: BuyVariant[] = [];
    if (random.length) {
      // Cada variante = contenido fijo + esa variante. Valor del producto = media.
      const byVariant = new Map<string, any[]>();
      for (const c of random) {
        const k = c.variant_code ?? String(c.id);
        if (!byVariant.has(k)) byVariant.set(k, []);
        byVariant.get(k)!.push(c);
      }
      for (const [code, vc] of byVariant) {
        const vp = collect([...fixed, ...vc]);
        const vs = scoreParts(vp, considerOwned);
        variants.push({ code, name: vc.map((c) => beyNames.get(c.beyblade_id) ?? '').filter(Boolean).join(' + ') || code, score: vs, parts: [...vp.values()].sort((a, b) => b.contribution - a.contribution) });
      }
      score = variants.reduce((n, v) => n + v.score, 0) / variants.length;
      parts = new Map();
      for (const v of variants) for (const p of v.parts) if (!parts.has(p.partId)) parts.set(p.partId, p);
      variants.sort((a, b) => b.score - a.score);
    } else {
      parts = collect(list);
      score = scoreParts(parts, considerOwned);
    }
    const sortedParts = [...parts.values()].sort((a, b) => b.contribution - a.contribution || b.share - a.share);
    const metaParts = sortedParts.filter((p) => p.isMeta);
    rows.push({
      productId: pr.id,
      name: pr.name,
      jpName: pr.jp_name,
      code: pr.product_code,
      brandId: pr.brand_id,
      productType: pr.product_type,
      releaseDate: pr.release_date,
      priceText: pr.price_text,
      imageId: pr.image_id,
      imageUrl: pr.image_url,
      ownedPacks: Number(pr.owned_packs),
      isRandom: random.length > 0,
      score,
      grade: 'D',
      metaParts,
      newMetaParts: metaParts.filter((p) => p.owned === 0).length,
      parts: sortedParts,
      variants,
      bestVariant: variants[0] ?? null,
      myPrice: pr.my_price ?? null,
      myCurrency: pr.my_currency ?? null,
      valuePer10: pr.my_price > 0 ? (score / pr.my_price) * 10 : null,
      wished: !!pr.wished,
    });
  }
  rows.sort((a, b) => b.score - a.score || (b.releaseDate ?? '').localeCompare(a.releaseDate ?? ''));
  // Nivel relativo al mejor producto del listado.
  const top = rows[0]?.score ?? 0;
  for (const r of rows) {
    const rel = top ? r.score / top : 0;
    r.grade = r.score < 0.5 ? 'D' : rel >= 0.7 ? 'S' : rel >= 0.45 ? 'A' : rel >= 0.25 ? 'B' : rel >= 0.1 ? 'C' : 'D';
  }
  if (o.sort === 'value') rows.sort((a, b) => (b.valuePer10 ?? -1) - (a.valuePer10 ?? -1) || b.score - a.score);
  return { period, comboSlots, rows: rows.slice(0, o.limit ?? 400), wishlist: wishlistSummary(db, rows, considerOwned) };
}

/**
 * Resumen de la lista de deseos: piezas del meta que conseguirías comprándolo todo (cada pieza una vez,
 * aunque venga en varios packs) y lo que costaría según los precios anotados.
 */
function wishlistSummary(db: Db, rows: BuyRow[], considerOwned: boolean) {
  const wished = rows.filter((r) => r.wished);
  const parts = new Map<number, BuyPart>();
  for (const r of wished) for (const p of r.parts) if (p.isMeta && !parts.has(p.partId)) parts.set(p.partId, { ...p, copies: 1 });
  let score = 0;
  for (const p of parts.values()) score += p.share * (considerOwned && p.owned > 0 ? OWNED_FACTOR : 1);
  const priced = wished.filter((r) => r.myPrice != null);
  const currencies = [...new Set(priced.map((r) => r.myCurrency))];
  return {
    count: db.get<any>('SELECT COUNT(*) n FROM wishlist')?.n ?? 0,
    shown: wished.length,
    score,
    newMetaParts: [...parts.values()].filter((p) => p.owned === 0).sort((a, b) => b.share - a.share),
    ownedMetaParts: [...parts.values()].filter((p) => p.owned > 0).length,
    total: currencies.length === 1 ? priced.reduce((n, r) => n + (r.myPrice ?? 0), 0) : null,
    currency: currencies.length === 1 ? currencies[0] : null,
    pricedCount: priced.length,
  };
}

/** Anota (o borra, con amount = null) el precio que has visto para un producto. */
export function setProductPrice(db: Db, productId: number, amount: number | null, currency: string) {
  if (!db.get('SELECT 1 FROM catalog_products WHERE id = ?', productId)) throw new VaultError('not_found', tc("El producto no existe"));
  if (amount == null || Number.isNaN(amount)) {
    db.run('DELETE FROM product_prices WHERE product_id = ?', productId);
    return null;
  }
  if (amount < 0 || amount > 100000) throw new VaultError('invalid', tc("Precio no válido"));
  db.run(
    `INSERT INTO product_prices(product_id, amount, currency, updated_at) VALUES (?,?,?,?)
     ON CONFLICT(product_id) DO UPDATE SET amount = excluded.amount, currency = excluded.currency, updated_at = excluded.updated_at`,
    productId,
    Math.round(amount * 100) / 100,
    currency,
    nowIso(),
  );
  return amount;
}

/** Añade o quita un producto de la lista de deseos. */
export function setWished(db: Db, productId: number, wished: boolean) {
  if (!db.get('SELECT 1 FROM catalog_products WHERE id = ?', productId)) throw new VaultError('not_found', tc("El producto no existe"));
  if (wished) db.run('INSERT OR IGNORE INTO wishlist(product_id) VALUES (?)', productId);
  else db.run('DELETE FROM wishlist WHERE product_id = ?', productId);
  return wished;
}
