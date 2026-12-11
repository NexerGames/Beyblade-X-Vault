/**
 * Fuente: web oficial de Takara Tomy — listado de productos BEYBLADE X.
 * https://beyblade.takaratomy.co.jp/beyblade-x/lineup/
 *
 * No existe API: se lee la página pública del listado (permitida por su robots.txt) una sola vez
 * por actualización. Aporta datos oficiales: código, nombre japonés, categoría, precio, fecha e
 * imagen. No aporta montajes, por eso los productos nuevos que sólo aparecen aquí se marcan como
 * "pendientes de verificar" hasta que otra fuente (o el usuario) registre su contenido.
 */
import type { ProductRecord, SourceResult } from '../catalog/records';
import { emptyResult } from '../catalog/records';
import type { ProductType } from '../../shared/constants';
import { getText, type SourceContext } from './http';

export const TT_LINEUP = 'https://beyblade.takaratomy.co.jp/beyblade-x/lineup/';
export const TT_SOURCE = {
  key: 'takaratomy_official',
  name: 'Takara Tomy — web oficial (lineup)',
  url: TT_LINEUP,
  kind: 'html' as const,
  license: '© TOMY. Datos factuales del listado oficial (código, nombre, precio, fecha).',
  description: 'Listado oficial japonés. Detecta productos nuevos y aporta fechas, precios e imágenes oficiales.',
};

function decode(s: string) {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

function ttType(category: string, classes: string): ProductType | null {
  if (category.includes('ランダムブースター')) return 'random_booster';
  if (category.includes('スターター')) return 'starter';
  if (category.includes('ブースター')) return 'booster';
  if (category.includes('デッキ')) return 'deck_set';
  if (category.includes('バトル') || category.includes('スタジアム') || category.includes('エントリー')) return 'battle_set';
  if (category.includes('セット') || /\bset\b/.test(classes)) return 'multipack';
  return null;
}

export interface TTItem {
  code: string;
  name: string;
  category: string;
  classes: string;
  price: string | null;
  releaseDate: string | null;
  image: string | null;
  url: string | null;
}

export function parseLineup(html: string): TTItem[] {
  const items: TTItem[] = [];
  const liRe = /<li\s+class="([^"]*\bmix\b[^"]*)"[^>]*>([\s\S]*?)<\/li>/g;
  let m: RegExpExecArray | null;
  while ((m = liRe.exec(html))) {
    const classes = m[1];
    const body = m[2];
    const codeM = /<b>\s*([A-Z]{2,3}-\d{2,3}[A-Z]?)\s*<span>([\s\S]*?)<\/span>\s*<\/b>/.exec(body);
    if (!codeM) continue;
    const cat = /<p class="category">([\s\S]*?)<\/p>/.exec(body);
    const href = /<a\s+href="([^"]+)"/.exec(body);
    const img = /<img[^>]+src="([^"]+)"/.exec(body);
    const price = /<i>\s*([¥￥][\d,]+)/.exec(body);
    const date = /(\d{4})\.(\d{1,2})\.(\d{1,2})\s*発売/.exec(body);
    const abs = (u: string | undefined) => (u ? new URL(u, TT_LINEUP).toString() : null);
    items.push({
      code: codeM[1],
      name: decode(codeM[2]),
      category: decode(cat?.[1] ?? ''),
      classes,
      price: price ? '¥' + Number(price[1].replace(/[¥￥,]/g, '')).toLocaleString('en-US') : null,
      releaseDate: date ? `${date[1]}-${date[2].padStart(2, '0')}-${date[3].padStart(2, '0')}` : null,
      image: abs(img?.[1]),
      url: href && !/^https?:/.test(href[1]) ? abs(href[1]) : null,
    });
  }
  return items;
}

/** Herramientas (lanzadores, estadios, grips...) no contienen piezas de Beyblade. */
function isTool(it: TTItem) {
  return /\btool\b/.test(it.classes) || /ランチャー|スタジアム|グリップ|ケース|ツール|ワインダー/.test(it.category);
}

export async function fetchTakaraTomy(ctx: SourceContext): Promise<SourceResult> {
  const result = emptyResult();
  ctx.progress?.('Takara Tomy: leyendo el listado oficial…');
  const html = await getText(ctx, TT_LINEUP);
  const items = parseLineup(html);
  if (!items.length) throw new Error('No se reconocieron productos en la página oficial (puede haber cambiado su diseño)');
  const seen = new Set<string>();
  for (const it of items) {
    // Los códigos -00 se reutilizan para artículos de evento distintos: no sirven para cruzar datos.
    if (seen.has(it.code) || isTool(it) || /-00$/.test(it.code)) continue;
    seen.add(it.code);
    const type = ttType(it.category, it.classes);
    const rec: ProductRecord = {
      uid: `takara_tomy:${it.code}`,
      brand: 'takara_tomy',
      code: it.code,
      name: `${it.code} ${it.name}`,
      jpName: it.name,
      productType: type ?? 'other',
      series: 'Beyblade X',
      system: /^(BX|UX|CX)-/.exec(it.code)?.[1] ?? null,
      region: 'Japón (Takara Tomy)',
      releaseDate: it.releaseDate,
      priceText: it.price,
      imageUrl: it.image,
      officialUrl: it.url,
      contents: [],
      sourceRef: `${it.code} (lineup oficial)`,
      sourceUrl: it.url ?? TT_LINEUP,
      incomplete: true,
      // Estos campos sólo se usan si el producto no existía: no sustituyen a los del wiki.
      createOnly: ['name', 'productType', 'imageUrl', 'series', 'region', 'system', 'sourceRef', 'sourceUrl'],
    };
    result.products.push(rec);
  }
  result.notes!.push(`${result.products.length} productos oficiales leídos`);
  return result;
}
