// Registra TODAS las conexiones de red de una sesión completa (proceso principal + ventana + Chromium).
import { _electron as electron } from 'playwright-core';
const app = await electron.launch({ args: ['.'] });
// Antes de nada: interceptar fetch del proceso principal y todas las peticiones de Chromium.
await app.evaluate(({ session }) => {
  globalThis.__net = [];
  const orig = globalThis.fetch;
  globalThis.fetch = (url, init) => { globalThis.__net.push('main ' + String(url)); return orig(url, init); };
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => { globalThis.__net.push('chromium ' + d.url); cb({}); });
});
const win = await app.firstWindow();
await win.waitForSelector('.sidebar');
const go = async (h) => { await win.evaluate((x) => (location.hash = x), h); await win.waitForTimeout(1500); };
// Primer arranque: idioma y aviso legal
await win.waitForSelector('.lang-modal', { timeout: 10000 }).catch(() => {});
await win.locator('.lang-option:has-text("English")').click().catch(() => {});
await win.waitForTimeout(2500); await win.waitForSelector('.sidebar');
await win.locator('.modal button.primary').click().catch(() => {});
// Uso normal
await go('#/anadir'); await win.locator('input.input').first().fill('UX-03'); await win.waitForTimeout(900);
await win.locator('.list-item.clickable').first().click(); await win.waitForTimeout(1200);
await win.locator('.panel button.primary').last().click(); await win.waitForTimeout(1500);
for (const r of ['#/', '#/coleccion', '#/inventario', '#/mis-builds', '#/catalogo', '#/identificar', '#/competitivo', '#/estadisticas', '#/ajustes']) await go(r);
await win.locator('.donate-btn').click(); await win.waitForTimeout(600); await win.keyboard.press('Escape');
// Actualizar catálogo + datos competitivos
await go('#/actualizaciones');
await win.locator('.update-chooser button.primary').click();
await win.waitForSelector('.update-chooser button.primary:not([disabled])', { timeout: 400000 });
// Detalle de un torneo (descarga el top 3)
await go('#/competitivo'); await win.locator('.tab').nth(2).click(); await win.waitForTimeout(1200);
await win.locator('.tourney-head').first().click(); await win.waitForTimeout(3500);
const net = await app.evaluate(() => globalThis.__net);
const hosts = new Map();
for (const line of net) {
  const [who, url] = line.split(' ');
  let host; try { const u = new URL(url); host = u.protocol === 'https:' || u.protocol === 'http:' ? u.host : u.protocol; } catch { host = url.slice(0, 30); }
  const k = `${who.padEnd(8)} ${host}`;
  hosts.set(k, (hosts.get(k) ?? 0) + 1);
}
console.log(`Total de peticiones registradas: ${net.length}`);
for (const [k, n] of [...hosts].sort()) console.log(`  ${k}  ×${n}`);
await app.close();
