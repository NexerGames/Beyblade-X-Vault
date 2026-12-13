/**
 * Changelog de las notas de la versión (Markdown de GitHub), para la ventana de actualización.
 *
 * Las notas pueden traer una sección por idioma, marcadas con comentarios HTML (invisibles en GitHub):
 *   <!-- lang:es --> … <!-- lang:en --> … <!-- lang:ja --> … <!-- lang:zh --> … <!-- /lang -->
 * Se muestra la del idioma de la app; si no existe, la inglesa, luego la española, y si las notas
 * no tienen secciones (versiones antiguas), todo el texto.
 * Sólo se interpreta un subconjunto seguro (títulos ###, listas -, **negrita**), nunca HTML.
 */
export type ChangelogBlock = { kind: 'h' | 'li' | 'p'; text: string };

export function pickLanguageSection(md: string, lang: string): string {
  const text = md.replace(/\r/g, '');
  const re = /<!--\s*lang:([a-z]{2})\s*-->([\s\S]*?)(?=<!--\s*(?:lang:[a-z]{2}|\/lang)\s*-->|$)/g;
  const sections = new Map<string, string>();
  for (const m of text.matchAll(re)) sections.set(m[1], m[2]);
  if (!sections.size) return text;
  return sections.get(lang) ?? sections.get('en') ?? sections.get('es') ?? [...sections.values()][0];
}

export function parseChangelog(md: string, lang = 'es'): ChangelogBlock[] {
  const lines = pickLanguageSection(md, lang).split('\n');
  const first = lines.findIndex((l) => /^#{2,4}\s/.test(l) && !/^##\s+Beyblade X Vault/i.test(l));
  const out: ChangelogBlock[] = [];
  for (const raw of first >= 0 ? lines.slice(first) : lines) {
    const l = raw.trim();
    if (!l || /^<!--.*-->$/.test(l) || /^\*[^*].*\*$/.test(l) || /^#\s|^##\s+Beyblade X Vault/i.test(l)) continue; // comentarios, pie en cursiva y título
    if (/^#{2,4}\s/.test(l)) out.push({ kind: 'h', text: l.replace(/^#+\s*/, '') });
    else if (/^[-*]\s/.test(l)) out.push({ kind: 'li', text: l.replace(/^[-*]\s+/, '') });
    else out.push({ kind: 'p', text: l });
  }
  return out;
}
