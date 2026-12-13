// Simula que GitHub tiene publicada la v1.1.0 y comprueba el aviso y la descarga directa.
import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
await app.evaluate(({ shell }) => {
  globalThis.__opened = [];
  shell.openExternal = async (u) => { globalThis.__opened.push(u); };
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith('https://api.github.com/repos/NexerGames/Beyblade-X-Vault/releases/latest'))
      return new Response(JSON.stringify({ tag_name: 'v1.1.0', html_url: 'https://github.com/NexerGames/Beyblade-X-Vault/releases/tag/v1.1.0', body: '- Nueva sección Mis builds\n- Mejoras de rendimiento', published_at: '2027-01-10T10:00:00Z', assets: [{ name: 'BeybladeXVault-Portable.exe', browser_download_url: 'https://github.com/NexerGames/Beyblade-X-Vault/releases/download/v1.1.0/BeybladeXVault-Portable.exe' }] }), { status: 200 });
    return orig(url, init);
  };
});
const win = await app.firstWindow();
await win.waitForSelector('.sidebar');
await win.evaluate(() => { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); localStorage.removeItem('bxv:lastUpdateCheck'); location.reload(); });
await win.waitForSelector('.update-banner', { timeout: 15000 });
await win.locator('.modal-foot button:has-text("Más tarde")').click(); // la ventana de novedades se abre sola
await win.waitForTimeout(800);
await win.screenshot({ path: out + '/banner.png' });
await win.locator('.update-banner button:has-text("Descargar")').click();
await win.waitForTimeout(500);
console.log('Aviso mostrado: sí');
console.log('Enlace abierto al pulsar Descargar:', await app.evaluate(() => globalThis.__opened));
await win.locator('.update-banner button:has-text("Ver novedades")').click(); await win.waitForTimeout(700);
await win.screenshot({ path: out + '/novedades.png' });
await win.keyboard.press('Escape');
await win.evaluate(() => (location.hash = '#/ajustes')); await win.waitForTimeout(1200);
await win.locator('button:has-text("Buscar actualizaciones")').click(); await win.waitForTimeout(1200);
console.log('Ajustes → Buscar actualizaciones:', await win.locator('.badge:has-text("Nueva versión")').textContent());
await app.close();
