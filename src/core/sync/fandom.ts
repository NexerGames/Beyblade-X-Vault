/**
 * Fuente: Beyblade Wiki (Fandom) — https://beyblade.fandom.com
 *
 * Se usa la API pública de MediaWiki (api.php), documentada y pensada para acceso programático.
 * No se descarga HTML ni se esquivan protecciones. El contenido es CC BY-SA 3.0: se conserva
 * la referencia (título y URL de la página) de cada elemento para atribuirlo.
 *
 * Datos que se obtienen de las fichas ("infobox"):
 *  - {{Beyblade Infobox}}: montaje oficial (BladeX/LockChip/MainBlade/.../Ratchet/Bit), códigos
 *    de producto Takara Tomy y Hasbro, nombre Hasbro, fechas, precio.
 *  - {{Part Infobox}}: piezas (clasificación, abreviatura, peso, estadísticas, descripción).
 *  - {{Product Infobox}}: packs (Random Boosters, Deck Sets, Battle Sets, Dual Packs...).
 */
import type { BeybladeRecord, PartRecord, ProductContentRecord, ProductRecord, SourceResult } from '../catalog/records';
import { emptyResult } from '../catalog/records';
import type { PartKind, ProductType, Slot } from '../../shared/constants';
import { slugify } from '../util';
import { firstLine, imageFileName, imageTabs, infobox, links, normalizePrice, parseWikiDate, plain } from './wikitext';
import { getJson, type SourceContext } from './http';

export const WIKI_BASE = 'https://beyblade.fandom.com';
export const WIKI_API = `${WIKI_BASE}/api.php`;
export const WIKI_SOURCE = {
  key: 'beyblade_wiki',
  name: 'Beyblade Wiki (Fandom)',
  url: WIKI_BASE + '/wiki/Beyblade_X',
  kind: 'api' as const,
  license: 'CC BY-SA 3.0 — contenido de la comunidad de Beyblade Wiki',
  description: 'API pública MediaWiki. Montajes oficiales, códigos Takara Tomy/Hasbro, piezas y packs.',
};

const CATEGORY_RE =
  /^Beyblade X(?: \(Season \d+\))? (Beyblades|Parts|Random Boosters|Boosters|3-Packs|Dual Packs|Battle Sets|Packs|Collab Multipacks|Deck Cases|Launcher Sets|Starter Packs|Booster Packs|Multipacks|Sets|Deck Sets)$/;

/** Categorías generales donde también hay productos de Beyblade X (p. ej. sets recién creados sin categoría específica). */
const TOOL_TITLE_RE = /(launcher|stadium|grip|gear case|battle pass|deck case|container|storage box|commemorative box|x-treme box)\b/i;
const ROOT_CATEGORY_RE = /^Beyblade X(?: \(Season \d+\))?$/;
const EXTRA_CATEGORIES = ['Basic Line', 'Unique Line', 'Custom Line'];

export const pageUrl = (title: string) => `${WIKI_BASE}/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

const FIELD_SLOTS: [string, Slot][] = [
  ['BladeX', 'blade'],
  ['Blade', 'blade'],
  ['RatchetBlade', 'ratchet_blade'],
  ['LockChip', 'lock_chip'],
  ['MainBlade', 'main_blade'],
  ['OverBlade', 'over_blade'],
  ['MetalBlade', 'metal_blade'],
  ['AssistBlade', 'assist_blade'],
  ['Ratchet', 'ratchet'],
  ['RatchetBit', 'ratchet_bit'],
  ['Bit', 'bit'],
];

const words = (s: string) =>
  s
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((w) => w.replace(/s$/, ''))
    .filter((w) => w.length >= 3);
/** ¿Comparten alguna palabra dos nombres de pieza? ("CrocoCrunch" y "Bite Croc" comparten "croc"). */
export function sharesWord(a: string, b: string) {
  const wb = words(b);
  return words(a).some((x) => wb.some((y) => x === y || (Math.min(x.length, y.length) >= 4 && (x.startsWith(y) || y.startsWith(x)))));
}

/** Prefijo del título de las páginas de pieza del wiki según el hueco ("Blade - Savage Bear"). */
const PART_TITLE_PREFIX: Partial<Record<Slot, string[]>> = {
  blade: ['Blade'],
  ratchet_blade: ['Blade', 'Ratchet-Integrated Blade'],
  lock_chip: ['Lock Chip'],
  main_blade: ['Main Blade'],
  assist_blade: ['Assist Blade'],
  over_blade: ['Over Blade'],
  metal_blade: ['Metal Blade'],
  ratchet: ['Ratchet'],
  ratchet_bit: ['Ratchet Bit', 'Ratchet'],
  bit: ['Bit'],
};

const CLASSIFICATION: Record<string, PartKind> = {
  blade: 'blade',
  'ratchet-integrated blade': 'ratchet_blade',
  'lock chip': 'lock_chip',
  'main blade': 'main_blade',
  'assist blade': 'assist_blade',
  'over blade': 'over_blade',
  'metal blade': 'metal_blade',
  ratchet: 'ratchet',
  'ratchet-integrated bit': 'ratchet_bit',
  bit: 'bit',
};

export const partUid = (kind: PartKind, name: string) => `${kind}:${slugify(name)}`;
/** Takara Tomy reutiliza los códigos "-00" (BX-00, UX-00, CX-00) para productos de evento distintos. */
export const isSharedCode = (code: string | null | undefined) => !!code && /-00$/.test(code);
export const productUid = (brand: string, code: string | null, name: string) =>
  code && !isSharedCode(code) ? `${brand}:${code}` : code ? `${brand}:${code}:${slugify(name)}` : `${brand}:name:${slugify(name)}`;
/** En productos japoneses manda la web oficial para fecha, precio y nombre japonés. */
const TT_OFFICIAL_FIELDS = ['releaseDate', 'priceText', 'jpName'];
export const beyUid = (title: string) => `bey:${slugify(title)}`;

function systemOf(v: string | undefined, code?: string | null): string | null {
  const s = plain(v).toLowerCase();
  if (s.includes('basic line')) return 'BX';
  if (s.includes('unique line')) return 'UX';
  if (s.includes('custom line')) return 'CX';
  if (code) {
    const m = /^(BX|UX|CX)-/.exec(code);
    if (m) return m[1];
  }
  return null;
}

export interface CodeEntry {
  code: string;
  variant: string | null;
  brand: 'takara_tomy' | 'hasbro' | 'other';
}

/** "BX-08 (Takara Tomy)<br>G0196 (Hasbro)" / "BX-14 05 (Takara Tomy)" -> entradas. */
export function parseCodes(v: string | undefined): CodeEntry[] {
  const out: CodeEntry[] = [];
  for (const line of plain(v).split('\n')) {
    const m = /^\s*([A-Z]{1,4}-?\d{2,5}[A-Z]?)(?:\s+(\d{1,2}))?\s*(?:\(([^)]*)\))?/.exec(line);
    if (!m) continue;
    const label = (m[3] ?? '').toLowerCase();
    let brand: CodeEntry['brand'] = 'other';
    if (label.includes('hasbro')) brand = 'hasbro';
    else if (label.includes('takara')) brand = 'takara_tomy';
    else if (/^(BX|UX|CX)-/.test(m[1])) brand = 'takara_tomy';
    else if (/^[A-Z]\d{4}$/.test(m[1])) brand = 'hasbro';
    out.push({ code: m[1], variant: m[2] ? m[2].padStart(2, '0') : null, brand });
  }
  return out;
}

export function typeFromText(s: string): ProductType | null {
  const t = s.toLowerCase();
  if (t.includes('random booster')) return 'random_booster';
  if (t.includes('dual pack')) return 'dual_pack';
  if (t.includes('deck set') || t.includes('deck case')) return 'deck_set';
  if (/battle set|stadium set|entry set|battle entry|rail battle|arena set/.test(t)) return 'battle_set';
  if (/3-pack|three pack|multipack|multi-pack|multi pack|triple|collab|team pack/.test(t)) return 'multipack';
  if (t.includes('booster')) return 'booster';
  if (t.includes('starter')) return 'starter';
  if (/\bset\b|customize set/.test(t)) return 'multipack';
  return null;
}

const TYPE_NAME: Record<ProductType, string> = {
  single: '',
  starter: 'Starter',
  booster: 'Booster',
  random_booster: 'Random Booster',
  multipack: 'Set',
  dual_pack: 'Dual Pack',
  deck_set: 'Deck Set',
  battle_set: 'Battle Set',
  other: '',
};

const WEST_TYPE_NAME: Record<ProductType, string> = {
  single: '',
  starter: 'Starter Pack',
  booster: 'Booster Pack',
  random_booster: 'Random Booster',
  multipack: 'Multipack',
  dual_pack: 'Dual Pack',
  deck_set: 'Deck Set',
  battle_set: 'Battle Set',
  other: '',
};

function isImageName(s: string) {
  return /\.(png|jpe?g|gif|webp)$/i.test(s.trim()) && !s.includes('<');
}

function westernNameFromAka(aka: string | undefined): string | null {
  for (const line of plain(aka).split('\n')) {
    if (/\(hasbro\)/i.test(line) && !/anime|manga/i.test(line)) return line.replace(/\((?:hasbro)\)/i, '').trim();
  }
  return null;
}

/** Introducción de la página (texto tras la ficha), con enlaces todavía en wikitexto. */
function introOf(text: string): string {
  const afterBox = text.replace(/\{\{(?:Beyblade|Part|Product) Infobox[\s\S]*?\n\}\}/, '');
  const idx = afterBox.search(/\n==/);
  return (idx >= 0 ? afterBox.slice(0, idx) : afterBox).slice(0, 4000);
}

function sentences(s: string): string[] {
  return s.split(/(?<=[.!?])\s+(?=[A-Z'\[])/);
}

const PACKISH = /(Set|Pack|Booster|Case|Vol\.|Kit|Collection|Multipack|Bundle)/i;

interface BeyParse {
  rec: BeybladeRecord;
  codes: CodeEntry[];
  imageFile: string | null;
  priceTT: string | null;
  priceWest: string | null;
  releaseJp: string | null;
  releaseWest: string | null;
  ttPack: { title: string | null; type: ProductType | null };
  westPack: { title: string | null; type: ProductType | null };
  slotNames: Partial<Record<Slot, string>>;
}

export function parseBeybladePage(title: string, text: string): BeyParse | null {
  const ib = infobox(text, 'Beyblade Infobox');
  if (!ib) return null;
  const series = plain(ib.Series);
  if (series && !/beyblade x/i.test(series)) return null;
  const codes = parseCodes(ib.ProductCode);
  const parts: Partial<Record<Slot, string>> = {};
  const slotNames: Partial<Record<Slot, string>> = {};
  for (const [field, slot] of FIELD_SLOTS) {
    if (parts[slot]) continue;
    const v = firstLine(ib[field]).replace(/\s*\((?:Hasbro|Takara Tomy)[^)]*\)\s*$/i, '').trim();
    if (!v || v === '-' || /^n\/?a$/i.test(v)) continue;
    parts[slot] = partUid(slot, v);
    slotNames[slot] = v;
  }
  const hasTop = !!(parts.blade || parts.ratchet_blade || parts.lock_chip || parts.main_blade);
  const hasBottom = !!(parts.bit || parts.ratchet_bit);
  const imageFile = [ib.Image, ib.Image1].map(imageFileName).find(Boolean) ?? null;

  // Sólo el primer párrafo y, por marca, la primera frase que describe el lanzamiento:
  // las frases posteriores suelen hablar de reediciones (p. ej. "Version 2.0 ... Customize Set C").
  const intro = introOf(text).trim().split(/\n\s*\n/)[0];
  const ttPack = { title: null as string | null, type: null as ProductType | null, done: false };
  const westPack = { title: null as string | null, type: null as ProductType | null, done: false };
  for (const s of sentences(intro)) {
    if (!/\b(?:was|were|been)\s+(?:later\s+|first\s+|also\s+|then\s+)?released\b|\bdebuted\b/i.test(s)) continue;
    const isHasbro = /Hasbro/.test(s);
    const isTT = !isHasbro && /(Takara Tomy|Japan)/.test(s);
    if (!isHasbro && !isTT) continue;
    const target = isHasbro ? westPack : ttPack;
    if (target.done) continue;
    target.title = links(s).find((l) => PACKISH.test(l) && !/^(Hasbro|Takara Tomy)$/.test(l)) ?? null;
    target.type = typeFromText(plain(s).replace(/Beyblade X/g, ''));
    target.done = true;
  }

  const rec: BeybladeRecord = {
    uid: beyUid(title),
    name: title,
    westernName: westernNameFromAka(ib.AKA),
    jpName: firstLine(ib.JPName) || null,
    system: systemOf(ib.System, codes.find((c) => c.brand === 'takara_tomy')?.code),
    type: firstLine(ib.Type) || null,
    spin: firstLine(ib.SpinDirection) || null,
    parts,
    sourceRef: title,
    sourceUrl: pageUrl(title),
    incomplete: !hasTop || !hasBottom || codes.length === 0,
  };
  const price = normalizePrice(ib.Price) ?? '';
  return {
    rec,
    codes,
    imageFile,
    priceTT: price.split(' / ').find((p) => p.startsWith('¥')) ?? null,
    priceWest: price.split(' / ').find((p) => p.startsWith('US$')) ?? price.split(' / ').find((p) => !p.startsWith('¥')) ?? null,
    releaseJp: parseWikiDate(ib.ReleaseJP),
    releaseWest: parseWikiDate(ib.ReleaseUS) ?? parseWikiDate(ib.ReleaseEU) ?? parseWikiDate(ib.ReleaseCA) ?? parseWikiDate(ib.ReleaseAU) ?? parseWikiDate(ib.ReleaseUK),
    ttPack,
    westPack,
    slotNames,
  };
}

interface PartParse {
  rec: PartRecord;
  imageFile: string | null;
}

export function parsePartPage(title: string, text: string): PartParse | null {
  const ib = infobox(text, 'Part Infobox');
  if (!ib) return null;
  const series = plain(ib.Series);
  if (series && !/beyblade x/i.test(series)) return null;
  const dash = title.indexOf(' - ');
  const prefix = dash > 0 ? title.slice(0, dash) : '';
  const name = dash > 0 ? title.slice(dash + 3).trim() : firstLine(ib.Name) || title;
  const kind = CLASSIFICATION[firstLine(ib.Classification).toLowerCase()] ?? CLASSIFICATION[prefix.toLowerCase()];
  if (!kind) return null;
  const aka = plain(ib.AKA).split('\n');
  const abbreviation = aka.find((a) => /^[A-Za-z0-9+]{1,4}$/.test(a.trim())) ?? null;
  const aliases = new Set<string>();
  const ibName = firstLine(ib.Name);
  if (ibName && ibName !== name) aliases.add(ibName);
  const western = westernNameFromAka(ib.AKA);
  if (western) aliases.add(western);
  const stats: Record<string, number> = {};
  for (const [k, label] of [
    ['AttackStat', 'attack'],
    ['DefenseStat', 'defense'],
    ['StaminaStat', 'stamina'],
    ['DashStat', 'dash'],
    ['BurstResistanceStat', 'burst'],
    ['HeightStat', 'height'],
    ['WeightStat', 'weightStat'],
  ]) {
    const n = Number(firstLine(ib[k]));
    if (ib[k] && Number.isFinite(n)) stats[label] = n;
  }
  const descMatch = /<onlyinclude>([\s\S]*?)<\/onlyinclude>/i.exec(text);
  const weight = /([\d.]+)\s*g/.exec(firstLine(ib.Weight));
  const codes = parseCodes(ib.ProductCode);
  const imageFile = [ib.Image, ib.Image1].map(imageFileName).find(Boolean) ?? null;
  return {
    rec: {
      uid: partUid(kind, name),
      kind,
      name,
      abbreviation,
      jpName: firstLine(ib.JPName) || null,
      westernName: western,
      aliases: [...aliases],
      system: systemOf(ib.System, codes[0]?.code),
      type: firstLine(ib.Type) || null,
      spin: firstLine(ib.SpinDirection) || null,
      weightG: weight ? Number(weight[1]) : null,
      description: descMatch ? plain(descMatch[1]).slice(0, 1500) : null,
      stats: Object.keys(stats).length ? stats : null,
      firstProductCode: codes[0]?.code ?? null,
      releaseJp: parseWikiDate(ib.ReleaseJP),
      releaseWest: parseWikiDate(ib.ReleaseUS) ?? parseWikiDate(ib.ReleaseEU) ?? parseWikiDate(ib.ReleaseCA),
      sourceRef: title,
      sourceUrl: pageUrl(title),
      // {{Provisional}} en el wiki indica artículo por redactar, no datos dudosos.
      incomplete: false,
    },
    imageFile,
  };
}

interface ProductParse {
  title: string;
  ib: Record<string, string>;
  codes: CodeEntry[];
  type: ProductType;
  imageFile: string | null;
  /** Pestañas de imagen (<tabber>): una foto por código o por marca. */
  tabs: { label: string; file: string }[];
  /** Enlaces del contenido (con variante si la hay). */
  entries: { target: string; variant: string | null; only: string | null }[];
  westernName: string | null;
  isRandom: boolean;
}

export function parseProductPage(title: string, text: string): ProductParse | null {
  // Los sets (Start Dash Set, Battle Entry Set, All In One Set…) usan "Beyblade Set Infobox".
  const ib = infobox(text, 'Product Infobox') ?? infobox(text, 'Beyblade Set Infobox');
  if (!ib) return null;
  // Lanzadores, estadios, grips, estuches…: no traen piezas de Beyblade (salvo los "Set"/"Pack", que se leen).
  if (TOOL_TITLE_RE.test(title) && !/\b(set|pack|multipack|2-pack)\b/i.test(title)) return null;
  const series = plain(ib.Series);
  if (series && !/beyblade x/i.test(series)) return null;
  const typeTxt = plain(ib.ProductType) + ' ' + title;
  const type = typeFromText(typeTxt) ?? 'other';
  const body = text.replace(/\{\{(?:Product|Beyblade Set) Infobox[\s\S]*?\n\}\}/, '');
  const cut = body.search(/\n==\s*(Gallery|Videos|Trivia|References|Breakdown)/i);
  const contentText = cut >= 0 ? body.slice(0, cut) : body;
  const entries: { target: string; variant: string | null; only: string | null }[] = [];
  for (const line of contentText.split('\n')) {
    if (!/^\s*[*#:]/.test(line) && !/^\s*\|/.test(line)) continue;
    const vm = /(?:BX|UX|CX)-\d+\s+(\d{1,2})\b/.exec(line) ?? /^\s*\*+\s*(\d{1,2})\s*[:.)]/.exec(line);
    // "Sword Dran 3-60F Starter Pack (D4730 Only)": sólo va en el producto con ese código.
    const only = /\(\s*([A-Z]{1,3}-?\d{2,5})\s+only\s*\)/i.exec(line)?.[1] ?? null;
    for (const l of links(line)) entries.push({ target: l, variant: vm ? vm[1].padStart(2, '0') : null, only });
  }
  const imageFile = [ib.Image, ib.Image1].map(imageFileName).find(Boolean) ?? null;
  return { title, ib, codes: parseCodes(ib.ProductCode), type, imageFile, tabs: imageTabs(text), entries, westernName: westernNameFromAka(ib.AKA), isRandom: type === 'random_booster' };
}

// ------------------------------------------------------------------------------------------

async function api(ctx: SourceContext, params: Record<string, string>): Promise<any> {
  const q = new URLSearchParams({ format: 'json', formatversion: '2', ...params });
  const j = await getJson(ctx, `${WIKI_API}?${q.toString()}`);
  if (j?.error) throw new Error(`API: ${j.error.info ?? j.error.code}`);
  return j;
}

async function categoryMembers(ctx: SourceContext, cat: string): Promise<string[]> {
  const out: string[] = [];
  let cont: Record<string, string> = {};
  for (let guard = 0; guard < 20; guard++) {
    const j = await api(ctx, { action: 'query', list: 'categorymembers', cmtitle: `Category:${cat}`, cmlimit: '500', cmnamespace: '0', ...cont });
    for (const m of j.query?.categorymembers ?? []) out.push(m.title);
    if (!j.continue?.cmcontinue) break;
    cont = { cmcontinue: j.continue.cmcontinue };
  }
  return out;
}

export async function fetchWiki(ctx: SourceContext): Promise<SourceResult> {
  const result = emptyResult();
  ctx.progress?.('Beyblade Wiki: buscando categorías de Beyblade X…');
  const cats = await api(ctx, { action: 'query', list: 'allcategories', acprefix: 'Beyblade X', aclimit: '500' });
  const catNames: string[] = (cats.query?.allcategories ?? []).map((c: any) => c.category ?? c['*']).filter((c: string) => CATEGORY_RE.test(c) || ROOT_CATEGORY_RE.test(c));
  for (const c of EXTRA_CATEGORIES) if (!catNames.includes(c)) catNames.push(c);
  if (!catNames.length) throw new Error('No se encontraron categorías de Beyblade X (¿ha cambiado la estructura del wiki?)');

  const titles = new Set<string>();
  for (const c of catNames) {
    ctx.progress?.(`Beyblade Wiki: categoría ${c}…`);
    try {
      for (const t of await categoryMembers(ctx, c)) titles.add(t);
    } catch (e) {
      result.failures.push({ ref: `Category:${c}`, error: (e as Error).message });
    }
  }

  const pages = new Map<string, string>();
  const list = [...titles];
  for (let i = 0; i < list.length; i += 50) {
    const batch = list.slice(i, i + 50);
    ctx.progress?.(`Beyblade Wiki: descargando fichas ${Math.min(i + 50, list.length)}/${list.length}…`);
    try {
      const j = await api(ctx, { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: batch.join('|') });
      for (const p of j.query?.pages ?? []) {
        const content = p.revisions?.[0]?.slots?.main?.content;
        if (typeof content === 'string') pages.set(p.title, content);
        else if (p.missing) result.failures.push({ ref: p.title, error: 'Página inexistente' });
      }
    } catch (e) {
      for (const t of batch) result.failures.push({ ref: t, error: (e as Error).message });
    }
  }

  const beys: BeyParse[] = [];
  const parts = new Map<string, PartParse>();
  const productPages: ProductParse[] = [];
  for (const [title, text] of pages) {
    try {
      const b = parseBeybladePage(title, text);
      if (b) {
        beys.push(b);
        continue;
      }
      const p = parsePartPage(title, text);
      if (p) {
        parts.set(p.rec.uid, p);
        continue;
      }
      const pr = parseProductPage(title, text);
      if (pr) productPages.push(pr);
    } catch (e) {
      result.failures.push({ ref: title, error: `No se pudo interpretar: ${(e as Error).message}` });
    }
  }

  // Imágenes: resolver nombres de archivo a URL (miniatura de 400 px).
  const files = new Set<string>();
  for (const b of beys) if (b.imageFile) files.add(b.imageFile);
  for (const p of parts.values()) if (p.imageFile) files.add(p.imageFile);
  for (const p of productPages) {
    if (p.imageFile) files.add(p.imageFile);
    for (const t of p.tabs) files.add(t.file);
  }
  const fileUrl = new Map<string, string>();
  const fl = [...files];
  for (let i = 0; i < fl.length; i += 50) {
    ctx.progress?.(`Beyblade Wiki: resolviendo imágenes ${Math.min(i + 50, fl.length)}/${fl.length}…`);
    try {
      const j = await api(ctx, { action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '400', titles: fl.slice(i, i + 50).map((f) => `File:${f}`).join('|') });
      const norm = new Map<string, string>((j.query?.normalized ?? []).map((n: any) => [n.to, n.from]));
      for (const p of j.query?.pages ?? []) {
        const info = p.imageinfo?.[0];
        if (!info) continue;
        const original = (norm.get(p.title) ?? p.title).replace(/^File:/, '');
        fileUrl.set(original, info.thumburl ?? info.url);
        fileUrl.set(p.title.replace(/^File:/, ''), info.thumburl ?? info.url);
      }
    } catch (e) {
      result.failures.push({ ref: 'Imágenes', error: (e as Error).message });
    }
  }
  const img = (f: string | null) => (f ? fileUrl.get(f) ?? fileUrl.get(f.replace(/_/g, ' ')) ?? null : null);

  // Piezas
  for (const p of parts.values()) result.parts.push({ ...p.rec, imageUrl: img(p.imageFile) });
  // Los Beyblades exclusivos de Hasbro citan las piezas con su nombre occidental
  // ("Arrow Wizard" = WizardArrow): se resuelven mediante el nombre Hasbro/alias de la pieza.
  const byAlias = new Map<string, string>();
  for (const p of parts.values()) {
    for (const a of [p.rec.westernName, ...(p.rec.aliases ?? [])]) if (a) byAlias.set(`${p.rec.kind}:${slugify(a)}`, p.rec.uid);
    byAlias.set(`${p.rec.kind}:${slugify(p.rec.name).replace(/-/g, '')}`, p.rec.uid);
  }
  for (const b of beys) {
    for (const [slot, uid] of Object.entries(b.rec.parts) as [Slot, string][]) {
      if (parts.has(uid)) continue;
      const alt = byAlias.get(uid) ?? byAlias.get(uid.replace(/-/g, ''));
      if (alt) b.rec.parts[slot] = alt;
    }
  }
  // Piezas citadas con un nombre cuya página del wiki se renombró ("Blade - BearScratch" → "Blade - Savage Bear")
  // o que no está en las categorías: se sigue la redirección del propio wiki para no duplicar la pieza.
  const unresolved = new Map<string, { slot: Slot; name: string }>();
  for (const b of beys)
    for (const [slot, uid] of Object.entries(b.rec.parts) as [Slot, string][]) if (!parts.has(uid)) unresolved.set(uid, { slot, name: b.slotNames[slot]! });
  if (unresolved.size) {
    const byTitle = new Map([...parts.values()].map((p) => [p.rec.sourceRef!, p.rec.uid]));
    const candidates = new Map<string, string>(); // título candidato → uid sin resolver
    for (const [uid, u] of unresolved) for (const pre of PART_TITLE_PREFIX[u.slot] ?? []) candidates.set(`${pre} - ${u.name}`, uid);
    const resolved = new Map<string, string>();
    const list = [...candidates.keys()];
    for (let i = 0; i < list.length; i += 50) {
      ctx.progress?.(`Beyblade Wiki: siguiendo páginas renombradas ${Math.min(i + 50, list.length)}/${list.length}…`);
      try {
        const j = await api(ctx, { action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', redirects: '1', titles: list.slice(i, i + 50).join('|') });
        const norm = new Map<string, string>((j.query?.normalized ?? []).map((n: any) => [n.to, n.from]));
        const redir = new Map<string, string>();
        for (const r of j.query?.redirects ?? []) redir.set(r.to, norm.get(r.from) ?? r.from);
        for (const p of j.query?.pages ?? []) {
          const content = p.revisions?.[0]?.slots?.main?.content;
          if (typeof content !== 'string') continue;
          const asked = redir.get(p.title) ?? norm.get(p.title) ?? p.title;
          const fromUid = candidates.get(asked);
          if (!fromUid || resolved.has(fromUid)) continue;
          let target = byTitle.get(p.title);
          if (!target) {
            const parsed = parsePartPage(p.title, content);
            if (parsed && parsed.rec.kind === unresolved.get(fromUid)!.slot) {
              if (!parts.has(parsed.rec.uid)) {
                parts.set(parsed.rec.uid, parsed);
                if (parsed.imageFile) {
                  const jj = await api(ctx, { action: 'query', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '400', titles: `File:${parsed.imageFile}` });
                  const info = jj.query?.pages?.[0]?.imageinfo?.[0];
                  if (info) fileUrl.set(parsed.imageFile, info.thumburl ?? info.url);
                }
                result.parts.push({ ...parsed.rec, imageUrl: img(parsed.imageFile) });
              }
              target = parsed.rec.uid;
            }
          }
          // Sólo si es la misma pieza con otro nombre (mismas palabras: "MammothTusk" = "Tusk Mammoth",
          // "BearScratch" = "Savage Bear"). Las piezas de colaboraciones que el wiki redirige al molde base
          // ("Mosasaurus" → "TriceraSpiky") son piezas distintas y no se fusionan.
          if (target && sharesWord(unresolved.get(fromUid)!.name, parts.get(target)?.rec.name ?? '')) resolved.set(fromUid, target);
        }
      } catch (e) {
        result.failures.push({ ref: 'Páginas renombradas', error: (e as Error).message });
      }
    }
    for (const b of beys)
      for (const [slot, uid] of Object.entries(b.rec.parts) as [Slot, string][]) {
        const to = resolved.get(uid);
        if (to) b.rec.parts[slot] = to;
      }
    result.merges = [...resolved].map(([from, to]) => ({ from, to }));
    if (resolved.size) result.notes!.push(`${resolved.size} pieza(s) resueltas siguiendo páginas renombradas del wiki`);
  }

  // Piezas citadas en montajes oficiales que no tienen página propia: se registran como pendientes.
  for (const b of beys) {
    for (const [slot, uid] of Object.entries(b.rec.parts) as [Slot, string][]) {
      if (!parts.has(uid) && !result.parts.some((x) => x.uid === uid)) {
        result.parts.push({ uid, kind: slot, name: b.slotNames[slot]!, sourceRef: b.rec.sourceRef, sourceUrl: b.rec.sourceUrl, incomplete: true });
      }
    }
  }

  // Beyblades
  for (const b of beys) result.beyblades.push({ ...b.rec, imageUrl: img(b.imageFile) });
  const beyByTitle = new Map(beys.map((b) => [b.rec.name, b]));

  // Productos: primero las páginas de producto, luego los derivados de los códigos de cada Beyblade.
  const products = new Map<string, ProductRecord & { derived?: boolean }>();
  const titleToUid = new Map<string, string[]>();
  const partByTitle = new Map([...parts.values()].map((p) => [p.rec.sourceRef!, p.rec.uid]));

  // El wiki enlaza a veces los Beyblades por su nombre de Hasbro ("Sword Dran 3-60F" = DranSword 3-60F).
  const beyByWest = new Map<string, BeyParse>();
  for (const b of beys) if (b.rec.westernName) beyByWest.set(slugify(b.rec.westernName), b);
  const findBey = (t: string) => beyByTitle.get(t) ?? beyByWest.get(slugify(t));
  for (const pp of productPages) {
    const contentsFor = (code: string | null) => {
    const contents: ProductContentRecord[] = [];
    const seen = new Set<string>();
    for (const e of pp.entries) {
      if (e.only && code && e.only.replace('-', '') !== code.replace('-', '')) continue;
      const bey = findBey(e.target);
      const key = bey ? `b:${bey.rec.uid}:${e.variant ?? ''}` : `p:${partByTitle.get(e.target) ?? ''}`;
      if (seen.has(key)) continue;
      if (bey) {
        seen.add(key);
        contents.push({ beyblade: bey.rec.uid, variant: e.variant, random: pp.isRandom });
      } else if (partByTitle.get(e.target)) {
        seen.add(key);
        contents.push({ part: partByTitle.get(e.target)! });
      }
    }
    return contents;
    };
    const codeEntries = pp.codes.length ? pp.codes : [{ code: null as any, variant: null, brand: (/hasbro/i.test(pp.title) ? 'hasbro' : 'takara_tomy') as CodeEntry['brand'] }];
    const uids: string[] = [];
    for (const ce of codeEntries) {
      const uid = productUid(ce.brand, ce.code ?? null, pp.title);
      const contents = contentsFor(ce.code ?? null);
      const isWest = ce.brand === 'hasbro';
      const price = normalizePrice(pp.ib.Price) ?? '';
      products.set(uid, {
        uid,
        brand: ce.brand,
        code: ce.code ?? null,
        name: isWest && pp.westernName ? pp.westernName : firstLine(pp.ib.Name) || pp.title,
        jpName: ce.brand === 'takara_tomy' ? firstLine(pp.ib.JPName) || null : null,
        productType: pp.type,
        series: plain(pp.ib.Series) || 'Beyblade X',
        system: systemOf(pp.ib.System, ce.code),
        region: isWest ? 'Occidente (Hasbro)' : 'Japón (Takara Tomy)',
        releaseDate: isWest
          ? parseWikiDate(pp.ib.ReleaseUS) ?? parseWikiDate(pp.ib.ReleaseEU) ?? parseWikiDate(pp.ib.ReleaseCA)
          : parseWikiDate(pp.ib.ReleaseJP),
        priceText: price.split(' / ').find((p) => (isWest ? !p.startsWith('¥') : p.startsWith('¥'))) ?? null,
        // Con pestañas de imagen, la del código ("D4730") o la de la marca ("Hasbro") de este producto.
        imageUrl:
          img(
            pp.tabs.find((t) => ce.code && t.label.replace(/[\s-]/g, '').toLowerCase() === ce.code.replace(/[\s-]/g, '').toLowerCase())?.file ??
              pp.tabs.find((t) => t.label.toLowerCase().replace(/\s/g, '') === (ce.brand === 'hasbro' ? 'hasbro' : 'takaratomy'))?.file ??
              pp.imageFile,
          ) ?? img(pp.imageFile),
        contents,
        sourceRef: pp.title,
        sourceUrl: pageUrl(pp.title),
        incomplete: !ce.code || contents.length === 0,
        createOnly: ce.brand === 'takara_tomy' ? TT_OFFICIAL_FIELDS : undefined,
      });
      uids.push(uid);
    }
    titleToUid.set(pp.title, uids);
  }

  for (const b of beys) {
    for (const ce of b.codes) {
      const isWest = ce.brand === 'hasbro';
      const pack = isWest ? b.westPack : b.ttPack;
      let uid = productUid(ce.brand, ce.code, pack.title ?? (isWest && b.rec.westernName ? b.rec.westernName : b.rec.name));
      // Si la página de pack enlazada existe pero no tiene código, se usa ese producto.
      if (!products.has(uid) && pack.title && titleToUid.has(pack.title)) {
        const cand = titleToUid.get(pack.title)!.find((u) => u.startsWith(ce.brand + ':'));
        if (cand && !products.get(cand)!.code && !isSharedCode(ce.code)) {
          const pr = products.get(cand)!;
          products.delete(cand);
          pr.uid = uid;
          pr.code = ce.code;
          products.set(uid, pr);
          titleToUid.set(pack.title, [uid]);
        }
      }
      // Código compartido (-00): si una página de pack con ese código ya contiene este Beyblade, se usa ese pack.
      if (isSharedCode(ce.code) && !products.has(uid)) {
        const owner = [...products.values()].find((p) => p.brand === ce.brand && p.code === ce.code && !p.derived && p.contents?.some((c) => c.beyblade === b.rec.uid));
        if (owner) uid = owner.uid;
      }
      let pr = products.get(uid);
      const beyName = isWest && b.rec.westernName ? b.rec.westernName : b.rec.name;
      const type: ProductType = ce.variant ? 'random_booster' : pack.type ?? (pack.title ? typeFromText(pack.title) ?? 'other' : 'single');
      if (!pr) {
        pr = {
          uid,
          brand: ce.brand,
          code: ce.code,
          name:
            pack.title && !ce.variant
              ? pack.title
              : ce.variant
                ? `${ce.code} Random Booster`
                : isWest
                  ? `${beyName}${WEST_TYPE_NAME[type] ? ' ' + WEST_TYPE_NAME[type] : ''}`
                  : `${ce.code} ${TYPE_NAME[type] ? TYPE_NAME[type] + ' ' : ''}${beyName}`,
          productType: type,
          series: 'Beyblade X',
          system: b.rec.system,
          region: isWest ? 'Occidente (Hasbro)' : 'Japón (Takara Tomy)',
          releaseDate: isWest ? b.releaseWest : b.releaseJp,
          priceText: (pack.title ? null : isWest ? b.priceWest : b.priceTT) ?? null,
          imageUrl: pack.title ? null : b.rec.imageUrl ?? img(b.imageFile),
          contents: [],
          sourceRef: b.rec.sourceRef,
          sourceUrl: b.rec.sourceUrl,
          incomplete: b.rec.incomplete,
          createOnly: ce.brand === 'takara_tomy' ? TT_OFFICIAL_FIELDS : undefined,
          derived: true,
        };
        products.set(uid, pr);
      } else if (pr.derived && !pack.title && !ce.variant && pr.contents!.length === 1 && !pr.contents!.some((c) => c.beyblade === b.rec.uid)) {
        // Varios Beyblades comparten código sin página de pack: nombre neutro basado en el código.
        pr.name = `${ce.code} ${(isWest ? WEST_TYPE_NAME : TYPE_NAME)[pr.productType ?? 'other'] || 'Pack'}`.trim();
        pr.imageUrl = null;
        pr.priceText = null;
        if (pr.productType === 'single' || pr.productType === 'starter') pr.productType = 'multipack';
      }
      if (!pr.contents!.some((c) => c.beyblade === b.rec.uid && (c.variant ?? null) === ce.variant)) {
        pr.contents!.push({ beyblade: b.rec.uid, variant: ce.variant, random: !!ce.variant });
      }
      if (b.rec.incomplete) pr.incomplete = true;
      if (!pr.releaseDate) pr.releaseDate = isWest ? b.releaseWest : b.releaseJp;
    }
  }
  for (const p of products.values()) {
    delete (p as any).derived;
    if (!p.contents?.length) p.incomplete = true;
    result.products.push(p);
  }
  result.notes!.push(`${pages.size} páginas analizadas en ${catNames.length} categorías`);
  return result;
}
