// Extrae todas las claves de traducción (texto en español) usadas por la interfaz.
import fs from 'node:fs';
import path from 'node:path';
const keys = new Set();
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
for (const f of walk('src/renderer').filter((f) => /\.(tsx?|ts)$/.test(f))) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/\btr?\(\s*(["'])((?:\\.|(?!\1).)*)\1/g)) {
    try { keys.add(m[1] === '"' ? JSON.parse(`"${m[2]}"`) : m[2].replace(/\\'/g, "'")); } catch {}
  }
}
// Etiquetas de constantes compartidas
const c = fs.readFileSync('src/shared/constants.ts', 'utf8');
for (const block of c.matchAll(/export const [A-Z_]+_LABEL[^=]*=\s*\{([\s\S]*?)\n\};/g)) for (const m of block[1].matchAll(/:\s*'([^']+)'/g)) keys.add(m[1]);
for (const m of c.matchAll(/label: '([^']+)'/g)) keys.add(m[1]);
for (const m of c.matchAll(/name: '([^']+)'/g)) keys.add(m[1]);
// Mensajes de error estáticos del núcleo
const walkCore = [...walk('src/core'), 'electron/main.ts'].filter((f) => f.endsWith('.ts'));
for (const f of walkCore) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/(?:new VaultError\(|assert\([^,]+,\s*)'[a-z_]+',\s*'([^'$]+)'/g)) keys.add(m[1]);
}
for (const f of walkCore) { const s = fs.readFileSync(f, 'utf8'); for (const m of s.matchAll(/\bA\('(?:info|warning)', '([^']+)'/g)) keys.add(m[1]); }
for (const f of walkCore) { const s = fs.readFileSync(f, 'utf8'); for (const m of s.matchAll(/\btc\((["'])((?:\\.|(?!\1).)*)\1/g)) { try { keys.add(m[1] === '"' ? JSON.parse('"' + m[2] + '"') : m[2]); } catch {} } }
for (const f of ['src/core/sync/fandom.ts', 'src/core/sync/takaratomy.ts', 'src/core/sync/engine.ts', 'src/core/competitive/beywatch.ts']) { const s = fs.readFileSync(f, 'utf8'); for (const m of s.matchAll(/\b(?:name|description|license): '([^']+)'/g)) keys.add(m[1]); for (const m of s.matchAll(/region: [^\n]*?'([^']*\([^']+\))'/g)) keys.add(m[1]); }
keys.add('Japón (Takara Tomy)'); keys.add('Occidente (Hasbro)');
const list = [...keys].filter((k) => /\p{L}/u.test(k)).sort();
fs.writeFileSync('src/shared/i18n/keys.json', JSON.stringify(list, null, 1));
console.log('claves:', list.length);
