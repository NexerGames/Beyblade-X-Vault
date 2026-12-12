// Recorre la app y detecta imágenes recortadas (por su caja, por object-fit o por contenedores con overflow).
import { _electron as electron } from 'playwright-core';
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
await win.waitForSelector('.sidebar');
await win.evaluate(() => { localStorage.setItem('bxv:language', 'es'); localStorage.setItem('bxv:legalSeen', '1'); location.reload(); });
await win.waitForTimeout(1500); await win.waitForSelector('.sidebar');
const go = async (h) => { await win.evaluate((x) => (location.hash = x), h); await win.waitForTimeout(1500); };
const hoverAudit = async (label, selector) => {
  const n = Math.min(await win.locator(selector).count(), 12);
  let bad = 0;
  for (let i = 0; i < n; i++) { await win.locator(selector).nth(i).hover(); await win.waitForTimeout(700); bad += await audit(label + ' (ratón encima #' + i + ')', false, true); }
  await win.mouse.move(2, 2);
  return bad;
};
const audit = async (label, retry = true, quiet = false) => {
  if (!quiet) { await win.mouse.move(2, 2); await win.waitForTimeout(300); }
  await win.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 4000); })))));
  const res = await win.evaluate(() => {
    const out = [];
    for (const img of document.images) {
      if (!img.naturalWidth) continue;
      const r = img.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      const cs = getComputedStyle(img);
      // Área real del dibujo dentro de la caja del <img>
      let cw = r.width, ch = r.height;
      const ratio = img.naturalWidth / img.naturalHeight;
      if (cs.objectFit === 'contain') { if (r.width / r.height > ratio) cw = r.height * ratio; else ch = r.width / ratio; }
      if (cs.objectFit === 'cover' && Math.abs(r.width / r.height - ratio) > 0.02) { out.push({ src: img.src.slice(-60), why: 'object-fit: cover recorta' }); continue; }
      const content = { left: r.left + (r.width - cw) / 2, right: r.right - (r.width - cw) / 2, top: r.top + (r.height - ch) / 2, bottom: r.bottom - (r.height - ch) / 2 };
      for (let p = img.parentElement; p && p !== document.body; p = p.parentElement) {
        const ps = getComputedStyle(p);
        if (ps.overflow === 'visible' && ps.overflowX === 'visible' && ps.overflowY === 'visible') continue;
        if (p.classList.contains('main') || p.classList.contains('modal-body') || p.classList.contains('results') || p.classList.contains('picker-menu') || p.classList.contains('table-wrap') || ps.overflowY === 'auto' || ps.overflowY === 'scroll') break; // contenedores con scroll: no es recorte
        const pr = p.getBoundingClientRect();
        const tol = 1.5;
        if (content.left < pr.left - tol || content.right > pr.right + tol || content.top < pr.top - tol || content.bottom > pr.bottom + tol) {
          out.push({ src: img.src.slice(-60), box: `${Math.round(cw)}x${Math.round(ch)}`, clip: p.className.toString().slice(0, 40), why: 'se sale del contenedor' });
          break;
        }
      }
    }
    return out;
  });
  if (res.length && retry) { await win.waitForTimeout(2000); return audit(label, false); }
  if (res.length) console.log(`✗ ${label}: ${res.length}\n` + res.slice(0, 6).map((x) => '   ' + JSON.stringify(x)).join('\n'));
  else if (!quiet) console.log(`✓ ${label}`);
  return res.length;
};
let total = 0;
// Datos: dos packs (uno CX) y builds desde Competitivo
for (const q of ['UX-03', 'CX-01']) {
  await go('#/anadir'); await win.locator('input.input').first().fill(q); await win.waitForTimeout(900);
  await win.locator('.list-item.clickable').first().click(); await win.waitForTimeout(1200);
  await win.locator('.panel button.primary').last().click(); await win.waitForTimeout(1500);
  total += await audit('detalle Beyblade ' + q);
}
await go('#/competitivo');
for (let i = 0; i < 3; i++) { await go('#/competitivo'); await win.locator('td button.btn.sm').nth(i * 2).click(); await win.waitForTimeout(1200); }
total += await audit('detalle build');
const routes = ['#/', '#/coleccion', '#/coleccion?tab=packs', '#/coleccion/pack/1', '#/inventario', '#/inventario/pieza/1', '#/mis-builds', '#/builds', '#/catalogo', '#/catalogo?tab=beyblades', '#/catalogo?tab=parts', '#/catalogo/producto/1', '#/catalogo/pieza/1', '#/catalogo/beyblade/1', '#/identificar', '#/competitivo', '#/mejores-compras', '#/historial', '#/buscar?q=Hexa', '#/anadir'];
for (const r of routes) { await go(r); total += await audit(r); }
for (const tab of ['Blades', 'Torneos']) { await go('#/competitivo'); await win.locator(`.tab:has-text("${tab}")`).click(); await win.waitForTimeout(1500); if (tab === 'Blades') { await win.locator('.tier-untiered button').click().catch(() => {}); await win.waitForTimeout(2500); } total += await audit('competitivo ' + tab); }
await win.locator('.tourney-head').first().click(); await win.waitForTimeout(3000); total += await audit('torneo top 3');
await go('#/identificar'); for (const tab of ['Ratchets', 'Blades']) { await win.locator(`.tab:has-text("${tab}")`).click(); await win.waitForTimeout(1500); total += await audit('identificar ' + tab); }
await go('#/coleccion'); await win.locator('.btn-group .btn').nth(1).click(); await win.waitForTimeout(900); total += await audit('colección lista');
await win.locator('.btn-group .btn').nth(2).click(); await win.waitForTimeout(900); total += await audit('colección tabla');
await win.keyboard.press('Control+K'); await win.keyboard.type('Ball'); await win.waitForTimeout(1500); total += await audit('buscador'); await win.keyboard.press('Escape');
await go('#/catalogo?tab=beyblades'); total += await hoverAudit('catálogo Beyblades', '.bey-card');
await go('#/identificar'); total += await hoverAudit('identificar Bits', '.gallery-item');
await go('#/coleccion'); total += await hoverAudit('colección', '.bey-card');
await go('#/mis-builds'); total += await hoverAudit('mis builds', '.mybuild-card');
console.log('TOTAL recortes:', total);
await app.close();
