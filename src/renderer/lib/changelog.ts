/**
 * Extrae el changelog de las notas de la versión (Markdown de GitHub) y lo muestra con formato.
 * Sólo se interpreta un subconjunto seguro (títulos ###, listas -, **negrita**), nunca HTML.
 */
export function parseChangelog(md: string): { kind: 'h' | 'li' | 'p'; text: string }[] {
  const lines = md.replace(/\r/g, '').split('\n');
  const first = lines.findIndex((l) => /^#{2,4}\s/.test(l) && !/^##\s+Beyblade X Vault/i.test(l));
  const out: { kind: 'h' | 'li' | 'p'; text: string }[] = [];
  for (const raw of first >= 0 ? lines.slice(first) : lines) {
    const l = raw.trim();
    if (!l || /^\*[^*].*\*$/.test(l) || /^#\s|^##\s+Beyblade X Vault/i.test(l)) continue; // pie en cursiva y título del documento
    if (/^#{2,4}\s/.test(l)) out.push({ kind: 'h', text: l.replace(/^#+\s*/, '') });
    else if (/^[-*]\s/.test(l)) out.push({ kind: 'li', text: l.replace(/^[-*]\s+/, '') });
    else out.push({ kind: 'p', text: l });
  }
  return out;
}
