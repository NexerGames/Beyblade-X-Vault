// Restaurar un Beyblade cuya pieza está en otro: el otro recupera su pieza de fábrica si está libre.
import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
await win.evaluate(() => { if (!localStorage.getItem('bxv:language')) { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); location.reload(); } }).catch(() => {});
await win.waitForTimeout(800); await win.waitForSelector('.sidebar');
const call = async (m, ...a) => { const r = await win.evaluate(([m, a]) => window.vault.call(m, a), [m, a]); if (!r.ok) throw new Error(m + ': ' + JSON.stringify(r)); return r.data; };
const pid = async (kind, search) => { const r = await call('catalog.parts', { kind, search }); const l = Array.isArray(r) ? r : r.items; if (!l[0]) throw new Error('pieza no encontrada: ' + search); return l[0].id; };
// Datos de prueba sólo en .devdata
const reg = await call('collection.registerPack', { name: 'Pack prueba restaurar', brandId: 1, productType: 'other', beyblades: [
  { name: 'WizardRod 5-70B', parts: { blade: await pid('blade', 'Wizard Rod'), ratchet: await pid('ratchet', '5-70'), bit: await pid('bit', 'Ball') } },
  { name: 'RocketGriffon GF', parts: { ratchet_blade: await pid('ratchet_blade', 'BulletGriffon'), bit: await pid('bit', 'Gear Flat') } },
] });
const [wizard, griffon] = reg.beybladeIds;
const gfBit = (await call('collection.beyblade', griffon)).current.find((c) => c.slot === 'bit');
await call('assembly.apply', wizard, { bit: gfBit.pieceId }, { allowTakeFromOther: true });
const show = async (id) => (await call('collection.beyblade', id)).current.map((c) => `${c.slot}:${c.partName}`).join(', ');
console.log('antes  Wizard:', await show(wizard), '| Griffon:', await show(griffon));
await win.evaluate((x) => (location.hash = x), `#/coleccion/beyblade/${griffon}`);
await win.waitForTimeout(1500);
await win.keyboard.press('r'); await win.waitForTimeout(1500);
console.log('ventana:', await win.locator('.modal h2').textContent());
console.log('aviso:', (await win.locator('.modal td .small').allTextContents()).join(' | '));
await win.locator('.modal label.check:has-text("Tomar las piezas")').click();
await win.screenshot({ path: out + '/restaurar.png' });
await win.locator('.modal-foot .btn.primary:has-text("Restaurar")').click(); await win.waitForTimeout(1500);
console.log('toast:', await win.locator('.toast').last().textContent().catch(() => '—'));
console.log('después Wizard:', await show(wizard), '| Griffon:', await show(griffon));
console.log('de fábrica:', (await call('collection.beyblade', wizard)).isOriginal, (await call('collection.beyblade', griffon)).isOriginal);
await call('collection.deletePack', reg.packId, { deletePieces: true }).catch((e) => console.log('limpieza', e.message));
console.log('errores', errors);
await app.close();
