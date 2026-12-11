import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const app = await electron.launch({ args: ['.'] });
let win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
const shot = async (n) => { await win.waitForTimeout(900); await win.screenshot({ path: `${out}/${n}.png` }); };
const go = async (h) => { await win.evaluate((x) => (location.hash = x), h); await win.waitForTimeout(1300); };
await win.waitForSelector('.lang-modal'); await shot('00-elige-idioma');
await win.locator('.lang-option:has-text("English")').click();
await win.waitForTimeout(2500); await win.waitForSelector('.sidebar');
await shot('01-aviso-legal-en');
await win.locator('.modal button.primary').click();
await shot('02-dashboard-en');
// Pack + build desde Competitivo
await go('#/anadir'); await win.locator('input.input').first().fill('UX-03'); await win.waitForTimeout(900);
await win.locator('.list-item.clickable').first().click(); await win.waitForTimeout(1200);
await win.locator('.panel button.primary').last().click(); await win.waitForTimeout(1500);
await go('#/competitivo'); await win.locator('td button.btn.sm').first().click(); await win.waitForTimeout(1500);
await win.locator('td button.btn.sm').first().click().catch(() => {});
await go('#/competitivo'); await shot('03-competitive-en');
await go('#/mis-builds'); await shot('04-mybuilds-en');
await win.locator('.mybuild-card').first().click(); await win.waitForTimeout(1500); await shot('05-build-detail-en');
for (const [code, name] of [['ja', '日本語'], ['zh', '中文'], ['es', 'Español']]) {
  await go('#/ajustes');
  await win.locator(`.lang-option:has-text("${name}")`).click();
  await win.waitForTimeout(2500); await win.waitForSelector('.sidebar');
  await go('#/'); await shot(`06-dashboard-${code}`);
  await go('#/competitivo'); await shot(`07-competitive-${code}`);
}
console.log('errores', errors);
await app.close();
