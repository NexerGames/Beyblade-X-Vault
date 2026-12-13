// Ventana "Nueva actualización detectada" al abrir la app, con el changelog real (RELEASE_NOTES.md) y scroll.
import fs from 'node:fs';
import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const body = fs.readFileSync('RELEASE_NOTES.md', 'utf8');
const app = await electron.launch({ args: ['.'] });
await app.evaluate(({ shell }, body) => {
  shell.openExternal = async () => {};
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.github.com/repos/NexerGames/Beyblade-X-Vault/releases/latest'))
      return new Response(JSON.stringify({ tag_name: 'v9.9.9', html_url: 'https://github.com/NexerGames/Beyblade-X-Vault/releases/tag/v9.9.9', body, published_at: '2026-12-13T10:00:00Z', assets: [] }), { status: 200 });
    return orig(url, init);
  };
}, body);
const win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
const reopen = async () => { await win.evaluate(() => { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); localStorage.removeItem('bxv:lastUpdateCheck'); location.reload(); }); await win.waitForSelector('.sidebar'); await win.waitForTimeout(2500); };
await win.evaluate(() => localStorage.removeItem('bxv:skippedVersion'));
await reopen();
console.log('ventana al abrir:', await win.locator('.modal h2').textContent().catch(() => 'NO SALE'));
console.log('versiones:', await win.locator('.update-versions').textContent());
const box = await win.locator('.changelog').evaluate((e) => ({ alto: e.clientHeight, contenido: e.scrollHeight, ancho: e.closest('.modal').clientWidth }));
console.log('cuadro de cambios:', box, '→ scroll:', box.contenido > box.alto);
console.log('puntos de la lista:', await win.locator('.changelog li').count(), '| títulos:', await win.locator('.changelog h4').allTextContents());
console.log('botones:', await win.locator('.modal-foot button').allTextContents());
await win.screenshot({ path: out + '/popup.png' });
await win.locator('.modal-foot button:has-text("Más tarde")').click(); await win.waitForTimeout(400);
console.log('tras "Más tarde": ventana', await win.locator('.overlay').count(), '| barra', await win.locator('.update-banner').count());
await win.locator('.update-banner button:has-text("Ver novedades")').click(); await win.waitForTimeout(400);
console.log('"Ver novedades" la reabre:', await win.locator('.modal h2').textContent());
await win.locator('.modal-foot button:has-text("Saltar esta versión")').click(); await win.waitForTimeout(400);
console.log('tras saltar: ventana', await win.locator('.overlay').count(), '| barra', await win.locator('.update-banner').count());
await reopen();
console.log('al reabrir con la versión saltada: ventana', await win.locator('.overlay').count(), '| barra', await win.locator('.update-banner').count());
await win.evaluate(() => { localStorage.removeItem('bxv:skippedVersion'); localStorage.removeItem('bxv:lastUpdateCheck'); });
console.log('errores', errors);
await app.close();
