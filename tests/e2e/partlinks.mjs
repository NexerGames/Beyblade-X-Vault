import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
  await win.evaluate(() => { if (!localStorage.getItem('bxv:language')) { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); location.reload(); } }).catch(() => {});
  await win.waitForTimeout(800); await win.waitForSelector('.sidebar');
const go = async (h) => { await win.evaluate((x) => (location.hash = x), h); await win.waitForTimeout(1200); };
// 1) Faltante en la tabla de combinaciones
await go('#/competitivo');
await win.locator('.tab:has-text("Combinaciones")').click(); await win.waitForTimeout(900);
const link = win.locator('.badge.danger .part-link').first();
const name = await link.textContent();
await link.click(); await win.waitForTimeout(1200);
console.log('faltante', name, '→', win.url().split('#')[1], '| título:', await win.locator('.detail-hero h1').textContent());
await win.screenshot({ path: out + '/ficha.png' });
// 2) Chip dentro de un torneo
await go('#/competitivo');
await win.locator('.tab:has-text("Torneos")').click(); await win.waitForTimeout(900);
await win.locator('.tourney-head').first().click(); await win.waitForTimeout(2500);
const chip = win.locator('.tourney-body .chip-click').first();
const cname = (await chip.textContent()).trim();
await chip.click(); await win.waitForTimeout(1200);
console.log('chip torneo', cname, '→', win.url().split('#')[1], '| título:', await win.locator('.detail-hero h1').textContent());
console.log('packs que la incluyen:', await win.locator('.panel:has-text("Packs que la incluyen") .list-item').count());
console.log('errores', errors);
await app.close();
