// Ajustes → "Exportar para el móvil": el botón existe y el archivo generado es válido (sólo .devdata).
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
await win.evaluate(() => { if (!localStorage.getItem('bxv:language')) { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); location.reload(); } }).catch(() => {});
await win.waitForTimeout(800); await win.waitForSelector('.sidebar');
const call = async (m, ...a) => { const r = await win.evaluate(([m, a]) => window.vault.call(m, a), [m, a]); if (!r.ok) throw new Error(m + ': ' + JSON.stringify(r)); return r.data; };
// La prueba se hace en español aunque otra prueba haya dejado otro idioma.
await call('settings.set', { language: 'es' });
await win.evaluate(() => { localStorage.setItem('bxv:language', 'es'); location.reload(); });
await win.waitForTimeout(800); await win.waitForSelector('.sidebar');
// El diálogo de guardar se sustituye por una ruta fija de prueba.
const file = path.join(out, 'movil-e2e.html');
await app.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, file);
await app.evaluate(({ shell }) => { shell.showItemInFolder = () => {}; });
await win.evaluate(() => (location.hash = '#/ajustes'));
await win.waitForTimeout(1200);
const btn = win.locator('button:has-text("Exportar para el móvil")');
console.log('botón visible:', await btn.isVisible());
await btn.scrollIntoViewIfNeeded(); await win.screenshot({ path: out + '/pocket-settings.png' });
await btn.click(); await win.waitForTimeout(1500);
console.log('toast:', await win.locator('.toast').last().textContent().catch(() => 'ninguno'));
const html = fs.readFileSync(file, 'utf8');
const cards = (html.match(/class="card"/g) || []).length;
console.log("archivo", fs.statSync(file).size, "bytes · tarjetas", cards);
console.log('errores UI:', errors);
await app.close();
