// Competitivo → "Montar": elegir Beyblade y de dónde sale cada pieza (sólo .devdata; se limpia al terminar).
import { _electron as electron } from 'playwright-core';
const out = process.argv[2];
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
const errors = []; win.on('pageerror', (e) => errors.push(e.message));
await win.waitForSelector('.sidebar');
const call = async (m, ...a) => { const r = await win.evaluate(([m, a]) => window.vault.call(m, a), [m, a]); if (!r.ok) throw new Error(m + ': ' + JSON.stringify(r)); return r.data; };
await call('settings.set', { language: 'es' });
await win.evaluate(() => { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); localStorage.setItem('bxv:metaTab', '"combos"'); location.reload(); });
await win.waitForTimeout(1000); await win.waitForSelector('.sidebar');
const pid = async (kind, search) => { const r = await call('catalog.parts', { kind, search }); const l = Array.isArray(r) ? r : r.items; return l[0].id; };
// Un combo del meta con todas sus piezas en el catálogo
const combos = await call('meta.combos', { period: '90d', limit: 300 });
const combo = combos.find((c) => c.parts.every((p) => p.partId) && c.parts.length === 3 && c.parts.every((p) => ['blade', 'ratchet', 'bit'].includes(p.slot)));
console.log('combo elegido:', combo.displayName, combo.parts.map((p) => p.slot + '=' + p.partId).join(' '));
const donor = await call('collection.registerPack', { name: 'Pack prueba donante', brandId: 1, productType: 'starter',
  beyblades: [{ name: 'Donante prueba', parts: Object.fromEntries(combo.parts.map((p) => [p.slot, p.partId])) }] });
const target = await call('collection.registerPack', { name: 'Pack prueba destino', brandId: 1, productType: 'starter',
  beyblades: [{ name: 'AAA Destino prueba', parts: { blade: await pid('blade', 'Wizard Rod'), ratchet: await pid('ratchet', '5-70'), bit: await pid('bit', 'Ball') } }] });
const targetId = target.beybladeIds[0], donorId = donor.beybladeIds[0];
try {
  await win.evaluate(() => (location.hash = '#/competitivo'));
  await win.waitForTimeout(1500);
  await win.locator('.toolbar input.input').first().fill(combo.parts[0].name);
  await win.waitForTimeout(1200);
  const row = win.locator('tr', { hasText: combo.displayName }).first();
  console.log('botón Montar en la fila:', await row.locator('button:has-text("Montar")').count());
  await row.locator('button:has-text("Montar")').click();
  await win.waitForSelector('.modal');
  await win.waitForTimeout(1200);
  console.log('título:', await win.locator('.modal h2').textContent());
  const sel = win.locator('.modal select').first();
  console.log('Beyblade propuesto:', await sel.locator('option:checked').textContent());
  await sel.selectOption(String(targetId));
  await win.waitForTimeout(500);
  console.log('piezas:', await win.locator('.modal .mount-part select').evaluateAll((s) => s.map((x) => x.selectedOptions[0].textContent)));
  console.log('resumen:', await win.locator('.modal .mount-summary').innerText());
  await win.screenshot({ path: out + '/mount-modal.png' });
  await win.locator('.modal-foot .btn.primary').click();
  await win.waitForTimeout(1500);
  console.log('toast:', await win.locator('.toast').last().textContent().catch(() => 'ninguno'));
  console.log('ruta:', await win.evaluate(() => location.hash));
  const t = await call('collection.beyblade', targetId), d = await call('collection.beyblade', donorId);
  console.log('destino ahora:', t.currentText, '· donante ahora:', d.currentText || '(vacío)');
  const builds = await call('builds.list', {});
  const b = builds.find((x) => x.name === combo.displayName);
  console.log('build guardada:', !!b, b?.mode);
  await win.screenshot({ path: out + '/mount-after.png' });
  // Dentro de la build: "Desmontar de …" muestra a dónde vuelve cada pieza y las devuelve.
  await win.evaluate((x) => (location.hash = x), '#/builds/' + b.id);
  await win.waitForTimeout(1500);
  const ub = win.locator('button', { hasText: 'Desmontar de AAA Destino prueba' });
  console.log('botón desmontar en la build:', await ub.count());
  await ub.click(); await win.waitForSelector('.disasm-row'); await win.waitForTimeout(500);
  console.log('filas:', await win.locator('.disasm-row').evaluateAll((r) => r.map((x) => x.innerText.replace(/\s+/g, ' ').trim())));
  await win.screenshot({ path: out + '/disassemble-modal.png' });
  await win.locator('.modal-foot .btn.primary').click(); await win.waitForTimeout(1500);
  console.log('toast desmontar:', await win.locator('.toast').last().textContent().catch(() => 'ninguno'));
  const t2 = await call('collection.beyblade', targetId), d2 = await call('collection.beyblade', donorId);
  console.log('tras desmontar → destino:', t2.currentText, '· donante:', d2.currentText, '· donante de fábrica:', d2.isOriginal);
  console.log('botón tras desmontar:', await win.locator('button', { hasText: 'Desmontar de' }).count());
  if (b) await call('builds.delete', b.id);
} finally {
  // Primero el destino (libera las piezas del donante que lleva montadas) y luego el donante con sus piezas.
  await call('collection.deletePack', target.packId, { deletePieces: true });
  await call('collection.deletePack', donor.packId, { deletePieces: true });
}
const left = (await call('inventory.pieces', {})).filter((p) => !p.originPackId && !p.mountedBeybladeId);
for (const p of left.filter((p) => /^(R160|BIT-H|WR)-/.test(p.code))) await call('inventory.deletePiece', p.id);
console.log('piezas sueltas restantes:', (await call('inventory.pieces', {})).filter((p) => !p.originPackId).map((p) => p.code));
console.log('integridad:', (await call('backup.integrity')).ok);
console.log('errores UI:', errors);
await app.close();
