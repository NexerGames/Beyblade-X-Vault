// Flujos críticos sobre la aplicación real (Electron + SQLite).
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2] || 'e2e-flows';
fs.mkdirSync(out, { recursive: true });
const log = (...a) => console.log('·', ...a);
const errors = [];
async function launch() {
  const app = await electron.launch({ args: ['.'] });
  const win = await app.firstWindow();
  win.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message));
  win.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await win.waitForSelector('.sidebar', { timeout: 20000 });
  await win.evaluate(() => { if (!localStorage.getItem('bxv:language')) { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); location.reload(); } }).catch(() => {});
  await win.waitForTimeout(800); await win.waitForSelector('.sidebar');
  return { app, win };
}
let { app, win } = await launch();
const shot = async (n) => { await win.waitForTimeout(600); await win.screenshot({ path: path.join(out, n + '.png') }); };
const go = async (h) => { await win.evaluate((x) => (location.hash = x), h); await win.waitForTimeout(800); };
const toastText = async () => (await win.locator('.toast').allTextContents()).join(' | ');

async function addPack(query) {
  await go('#/anadir');
  await win.fill('input[placeholder^="Busca el pack"]', query);
  await win.waitForTimeout(900);
  await win.locator('.list-item.clickable').first().click();
  await win.waitForTimeout(1200);
  await win.locator('button:has-text("Añadir a mi colección")').click();
  await win.waitForTimeout(1500);
  log('pack añadido', query, '→', await toastText());
  return win.url();
}
const u1 = await addPack('BX-01');
const u2 = await addPack('BX-02');
const bey2 = u2.split('#')[1];
const bey1 = u1.split('#')[1];
log('beys', bey1, bey2);

// Cambiar Bit de bey1 tomando el de bey2 (conflicto con confirmación)
await go('#' + bey1);
await win.locator('.slot:has(.slot-kind:text("Bit")) button:has-text("Cambiar")').click();
await win.waitForTimeout(800);
await shot('01-cambiar-pieza');
await win.locator('.modal .list-item.clickable').first().click();
await win.waitForTimeout(800);
await shot('02-conflicto');
const conflictShown = await win.locator('.modal:has-text("La pieza está en uso")').count();
log('aviso de conflicto mostrado:', conflictShown > 0);
await win.locator('button:has-text("Sí, moverla")').click();
await win.waitForTimeout(1000);
await shot('03-bey1-modificado');
log('bey1 tras cambio →', await toastText());

// Restaurar bey2 (su Bit está en bey1)
await go('#' + bey2);
await win.locator('button:has-text("Restaurar montaje original")').click();
await win.waitForTimeout(900);
await shot('04-restaurar-preview');
const needs = await win.locator('.modal:has-text("Montada en otro Beyblade")').count();
log('restauración avisa pieza montada en otro:', needs > 0);
await win.locator('.modal label:has-text("Tomar las piezas montadas")').click();
await win.locator('.modal button:has-text("Restaurar")').last().click();
await win.waitForTimeout(1200);
await shot('05-bey2-restaurado');
log('restaurar →', await toastText());

// Build teórica
await go('#/builds?nueva=1');
await win.fill('input[placeholder="Wizard Rod Balance"]', 'Prueba Ataque');
for (const [slot, q] of [['Blade', 'DranSword'], ['Ratchet', '3-60'], ['Bit', 'Taper']]) {
  await win.locator(`.modal .slot:has(.slot-kind:text-is("${slot}")) .picker-btn`).click();
  await win.keyboard.type(q);
  await win.waitForTimeout(700);
  await win.keyboard.press('Enter');
  await win.waitForTimeout(300);
}
await shot('06-build-editor');
await win.locator('button:has-text("Guardar build")').click();
await win.waitForTimeout(1200);
await shot('07-build-detalle');
log('build →', await toastText());
await win.locator('button:has-text("Activar (reservar piezas)")').click();
await win.waitForTimeout(1000);
log('activar build →', await toastText());

// Inventario y disponibilidad
await go('#/inventario');
await shot('08-inventario');
const rows = await win.locator('.table tbody tr').count();
log('unidades en inventario:', rows);

// Copia de seguridad + integridad
await go('#/ajustes');
await win.locator('button:has-text("Crear copia ahora")').click();
await win.waitForTimeout(1500);
log('backup →', await toastText());
await win.locator('button:has-text("Comprobar integridad")').click();
await win.waitForTimeout(800);
log('integridad ok:', (await win.locator('.badge:has-text("Base de datos correcta")').count()) > 0);
await win.locator('button:has-text("Claro")').click();
await win.waitForTimeout(800);
await go('#' + bey1);
await shot('09-tema-claro');
await go('#/ajustes');
await win.locator('button:has-text("Oscuro")').click();

// Actualización real del catálogo
await go('#/actualizaciones');
await win.locator('.update-chooser button.primary').click();
await win.waitForSelector('.update-chooser button.primary:not([disabled])', { timeout: 300000 });
await win.waitForTimeout(1500);
await shot('10-actualizacion');
log('sync →', await toastText());

await go('#/historial');
await shot('11-historial');
const histCount = await win.locator('.tl-item').count();
log('eventos en historial:', histCount);

// Persistencia: cerrar y reabrir
await app.close();
({ app, win } = await launch());
await go('#/coleccion');
await win.waitForTimeout(800);
const cards = await win.locator('.bey-card').count();
log('Beyblades tras reabrir:', cards);
await shot('12-reabierta');
await app.close();
fs.writeFileSync(path.join(out, 'errors.json'), JSON.stringify(errors, null, 2));
log('ERRORES de interfaz:', errors.length ? errors : 'ninguno');
