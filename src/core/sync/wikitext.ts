/** Utilidades mínimas para leer plantillas (infobox) de wikitexto MediaWiki. */

/** Extrae el cuerpo de la primera plantilla {{Nombre ...}} respetando anidamiento. */
export function extractTemplate(text: string, name: string): string | null {
  const re = new RegExp(`\\{\\{\\s*${name.replace(/ /g, '[ _]')}\\s*(\\||\\n|\\}\\})`, 'i');
  const m = re.exec(text);
  if (!m) return null;
  let i = m.index + 2;
  let depth = 1;
  while (i < text.length && depth > 0) {
    if (text.startsWith('{{', i)) {
      depth++;
      i += 2;
    } else if (text.startsWith('}}', i)) {
      depth--;
      i += 2;
    } else i++;
  }
  return text.slice(m.index + 2, i - 2);
}

/** Separa los parámetros |clave=valor de una plantilla (ignorando | dentro de {{}} y [[]]). */
export function parseTemplateParams(body: string): Record<string, string> {
  const parts: string[] = [];
  let depthT = 0;
  let depthL = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{') {
      depthT++;
      cur += two;
      i++;
      continue;
    }
    if (two === '}}') {
      depthT--;
      cur += two;
      i++;
      continue;
    }
    if (two === '[[') {
      depthL++;
      cur += two;
      i++;
      continue;
    }
    if (two === ']]') {
      depthL--;
      cur += two;
      i++;
      continue;
    }
    if (body[i] === '|' && depthT === 0 && depthL === 0) {
      parts.push(cur);
      cur = '';
      continue;
    }
    cur += body[i];
  }
  parts.push(cur);
  const out: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq < 0) continue;
    const k = p.slice(0, eq).trim();
    const v = p.slice(eq + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

export function infobox(text: string, name: string): Record<string, string> | null {
  const raw = extractTemplate(text, name);
  if (raw === null) return null;
  // Los comentarios ("Archivo.jpg<!-- … -->", "G3063<!-- (Hasbro)… -->") no forman parte del valor.
  const body = raw.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  // Los campos de imagen pueden contener una galería: "<gallery>\nArchivo.png|Pie\n...</gallery>".
  // Se sustituye por el primer archivo para no romper el reparto de parámetros por "|".
  const flat = body.replace(/<gallery[^>]*>([\s\S]*?)<\/gallery>/gi, (_m, inner: string) => {
    const first = inner
      .split('\n')
      .map((l) => l.split('|')[0].trim())
      .find((l) => /\.(png|jpe?g|gif|webp)$/i.test(l));
    return first ?? '';
  }).replace(/<tabber>([\s\S]*?)<\/tabber>/gi, (_m, inner: string) => tabberFiles(inner)[0]?.file ?? '');
  return parseTemplateParams(flat);
}

/** Convierte un valor de wikitexto en texto plano. Mantiene los saltos de <br> como \n. */
export function plain(v: string | undefined | null): string {
  if (!v) return '';
  let s = v;
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/\{\{\s*Ruby\s*\|([^|}]*)\|[^}]*\}\}/gi, '$1');
  s = s.replace(/\{\{[^{}]*\}\}/g, '');
  s = s.replace(/\[\[(?:File|Image|Archivo):[^\]]*\]\]/gi, '');
  s = s.replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1');
  s = s.replace(/\[\[([^\]]*)\]\]/g, '$1');
  s = s.replace(/\[https?:\/\/\S+\s([^\]]*)\]/g, '$1');
  s = s.replace(/'''?/g, '');
  s = s.replace(/={2,}\s*([^=\n]+?)\s*={2,}/g, '\n$1:\n');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return s
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

export function firstLine(v: string | undefined | null): string {
  return plain(v).split('\n')[0]?.trim() ?? '';
}

/** Enlaces internos [[Destino|texto]] -> destinos. */
export function links(text: string): string[] {
  const out: string[] = [];
  const re = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.push(m[1].trim());
  return out;
}

const MONTHS: Record<string, number> = {
  january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12,
};

/** "July 15th, 2023" -> "2023-07-15"; "June 2025" -> "2025-06"; "2024" -> "2024". */
export function parseWikiDate(v: string | undefined | null): string | null {
  const s = firstLine(v);
  if (!s) return null;
  let m = /([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[3]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = /([A-Za-z]+),?\s+(\d{4})/.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[2]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, '0')}`;
  m = /(\d{4})[./-](\d{1,2})[./-](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{4})$/.exec(s);
  if (m) return m[1];
  return null;
}

/** Normaliza precios: "1400円" / "¥1,400（税込）" -> "¥1,400"; "USD$14.99" -> "US$14.99". */
export function normalizePrice(v: string | undefined | null): string | null {
  const s = plain(v);
  if (!s) return null;
  const out: string[] = [];
  for (const line of s.split('\n')) {
    let m = /(?:¥|￥)?\s*([\d,]+)\s*円/.exec(line) ?? /(?:¥|￥)\s*([\d,]+)/.exec(line);
    if (m) {
      out.push('¥' + Number(m[1].replace(/,/g, '')).toLocaleString('en-US'));
      continue;
    }
    m = /(USD|CAD|AUD|NZD|EUR|GBP)\s*\$?\s*([\d.,]+)/i.exec(line);
    if (m) {
      const cur = m[1].toUpperCase();
      const sym = cur === 'USD' ? 'US$' : cur === 'CAD' ? 'CA$' : cur === 'AUD' ? 'A$' : cur === 'NZD' ? 'NZ$' : cur === 'EUR' ? '€' : '£';
      out.push(sym + m[2]);
    }
  }
  return out.length ? [...new Set(out)].join(' / ') : null;
}

/** Imágenes de un bloque <tabber> ("|-|D4730=[[File:A.png]] |-|Hasbro=[[File:B.png]]") con su pestaña. */
export function tabberFiles(inner: string): { label: string; file: string }[] {
  const out: { label: string; file: string }[] = [];
  for (const m of inner.matchAll(/(?:^|\|-\|)\s*([^=|\n]+?)\s*=\s*\[\[(?:File|Image):([^|\]]+)/gi)) out.push({ label: m[1].trim(), file: m[2].trim() });
  return out;
}

/** Pestañas de imagen del campo Image de la ficha (vacío si no usa <tabber>). */
export function imageTabs(text: string): { label: string; file: string }[] {
  const m = /\|\s*Image1?\s*=\s*<tabber>([\s\S]*?)<\/tabber>/i.exec(text);
  return m ? tabberFiles(m[1]) : [];
}

/** Nombre de archivo de un valor de imagen: "A.png", "[[File:A.png|200px]]". */
export function imageFileName(v: string | undefined | null): string | null {
  if (!v) return null;
  const s = v.replace(/<!--[\s\S]*?(?:-->|$)/g, '').trim();
  const link = /\[\[(?:File|Image):([^|\]]+)/i.exec(s);
  const name = (link ? link[1] : s).trim();
  return /\.(png|jpe?g|gif|webp)$/i.test(name) && !name.includes('<') ? name : null;
}
