// Atajos de la ficha de Beyblade: D = desmontar, R = restaurar montaje original.
import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
await win.evaluate(() => { if (!localStorage.getItem('bxv:language')) { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); location.reload(); } }).catch(() => {});
await win.waitForTimeout(800); await win.waitForSelector('.sidebar');
const call = async (m, ...a) => { const r = await win.evaluate(([m, a]) => window.vault.call(m, a), [m, a]); if (!r.ok) throw new Error(m + ': ' + JSON.stringify(r)); return r.data; };
const pid = async (kind, search) => { const r = await call('catalog.parts', { kind, search }); const l = Array.isArray(r) ? r : r.items; return l[0].id; };
// Beyblade de prueba sólo en .devdata
const reg = await call('collection.registerPack', { name: 'Pack prueba atajos', brandId: 1, productType: 'starter',
  beyblades: [{ name: 'WizardRod 5-70B', parts: { blade: await pid('blade', 'Wizard Rod'), ratchet: await pid('ratchet', '5-70'), bit: await pid('bit', 'Ball') } }] });
const bey = { id: reg.beybladeIds[0] };
await win.evaluate((x) => (location.hash = x), `#/coleccion/beyblade/${bey.id}`);
await win.waitForTimeout(1500);
const title = await win.locator('.detail-hero h1').textContent();
console.log('ficha', bey.id, title);
await win.screenshot({ path: out + '/1-ficha.png' });
// Escribir una "d" en etiquetas no debe abrir nada
await win.locator('.detail-hero input').first().click();
await win.keyboard.press('d'); await win.waitForTimeout(400);
console.log('d en campo de texto abre diálogo:', await win.locator('.overlay').count() > 0);
await win.keyboard.press('Escape'); await win.locator('.detail-hero h1').click(); await win.keyboard.press('Backspace').catch(() => {});
await win.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {});
// R en un Beyblade de fábrica no debe hacer nada
await win.keyboard.press('r'); await win.waitForTimeout(400);
console.log('R estando de fábrica abre diálogo:', await win.locator('.overlay').count() > 0);
// D abre la confirmación de desmontar
await win.keyboard.press('d'); await win.waitForTimeout(500);
console.log('D abre:', await win.locator('.modal h2').textContent().catch(() => 'nada'));
// Con la confirmación abierta, R no debe abrir otra
await win.keyboard.press('r'); await win.waitForTimeout(300);
console.log('diálogos abiertos tras R:', await win.locator('.overlay').count());
await win.screenshot({ path: out + '/2-confirmar.png' });
await win.locator('.modal-foot .btn:has-text("Desmontar")').click(); await win.waitForTimeout(1200);
console.log('badge tras desmontar:', await win.locator('.detail-hero .badge.warn').textContent().catch(() => 'ninguno'));
// R abre restaurar
await win.keyboard.press('r'); await win.waitForTimeout(1200);
console.log('R abre:', await win.locator('.modal h2').textContent().catch(() => 'nada'));
await win.screenshot({ path: out + '/3-restaurar.png' });
await win.locator('.modal-foot .btn.primary:has-text("Restaurar")').click(); await win.waitForTimeout(1500);
console.log('badge tras restaurar:', await win.locator('.detail-hero .badge.ok').textContent().catch(() => 'ninguno'));
console.log('pistas en botones:', await win.locator('.btn kbd.btn-kbd').allTextContents());
await win.screenshot({ path: out + '/4-final.png' });
await call('collection.deletePack', reg.packId, { deletePieces: true }).catch((e) => console.log('limpieza', e.message));
console.log('errores', errors);
await app.close();
