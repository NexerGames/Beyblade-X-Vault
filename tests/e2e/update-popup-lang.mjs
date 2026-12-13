// La ventana de actualización muestra el changelog en el idioma de la app (secciones <!-- lang:xx --> de RELEASE_NOTES.md).
import fs from 'node:fs';
import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const body = fs.readFileSync('RELEASE_NOTES.md', 'utf8');
const app = await electron.launch({ args: ['.'] });
await app.evaluate((_e, body) => {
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
const before = await win.evaluate(() => localStorage.getItem('bxv:language'));
for (const lang of ['es', 'en', 'ja', 'zh']) {
  await win.evaluate((l) => window.vault.call('settings.set', [{ language: l }]), lang);
  await win.evaluate((l) => { localStorage.setItem('bxv:language', l); localStorage.setItem('bxv:legalSeen', '1'); localStorage.removeItem('bxv:lastUpdateCheck'); localStorage.removeItem('bxv:skippedVersion'); location.reload(); }, lang);
  await win.waitForSelector('.sidebar'); await win.waitForTimeout(3000);
  if (!(await win.locator('.changelog').count())) { await win.screenshot({ path: out + '/fallo.png' }); console.log('sin ventana', lang, await win.locator('.overlay h2').allTextContents()); break; }
  const title = await win.locator('.modal h2').textContent();
  const items = await win.locator('.changelog').innerText();
  console.log(`[${lang}] ${title} | ${items.replace(/\s+/g, ' ').slice(0, 90)}…`);
  await win.screenshot({ path: `${out}/popup-${lang}.png` });
}
await win.evaluate((b) => window.vault.call('settings.set', [{ language: b || 'es' }]), before);
await win.evaluate((b) => { if (b) localStorage.setItem('bxv:language', b); localStorage.removeItem('bxv:lastUpdateCheck'); }, before);
console.log('errores', errors);
await app.close();
