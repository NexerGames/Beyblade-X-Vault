// Busca textos visibles en español cuando la interfaz está en otro idioma.
import { _electron as electron } from 'playwright-core';
import fs from 'node:fs';
const lang = process.argv[2] || 'en';
const keys = new Set(JSON.parse(fs.readFileSync('src/shared/i18n/keys.json', 'utf8')));
const dict = JSON.parse(fs.readFileSync(`src/shared/i18n/${lang}.json`, 'utf8'));
const app = await electron.launch({ args: ['.'] });
const win = await app.firstWindow();
await win.waitForSelector('.sidebar');
await win.evaluate(async (l) => { localStorage.setItem('bxv:language', l); localStorage.setItem('bxv:legalSeen', '1'); await window.vault.call('settings.set', [{ language: l }]); location.reload(); }, lang);
await win.waitForTimeout(1500); await win.waitForSelector('.sidebar');
const go = async (h) => { await win.evaluate((x) => (location.hash = x), h); await win.waitForTimeout(1300); };
// datos
await go('#/anadir'); await win.locator('input.input').first().fill('UX-03'); await win.waitForTimeout(900);
await win.locator('.list-item.clickable').first().click(); await win.waitForTimeout(1200);
await win.locator('.panel button.primary').last().click(); await win.waitForTimeout(1500);
await go('#/competitivo'); await win.locator('td button.btn.sm').first().click(); await win.waitForTimeout(1200);
const found = new Map();
const spanish = /[áéíóúñ¿¡]|\b(de|del|los|las|para|con|sin|piezas?|tienes|puedes|pendientes?|actualizar|añadir|copia|montaje|catálogo|colección|ninguna?|todas?|todos)\b/i;
const collect = async (label) => {
  const texts = await win.evaluate(() => {
    const out = [];
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const t = w.currentNode.textContent.trim(); const el = w.currentNode.parentElement; if (t && el && el.offsetParent !== null && !el.closest('.tl-body, .mono, .chip, .config-row, .layer-name, .tourney-winner, .mybuild-name, .title, h1, b')) out.push(t); }
    for (const el of document.querySelectorAll('[placeholder],[title]')) { if (el.offsetParent !== null) { if (el.placeholder) out.push(el.placeholder); if (el.title) out.push(el.title); } }
    return out;
  });
  for (const t of texts) {
    const isKey = keys.has(t) && dict[t] && dict[t] !== t;
    if (isKey || (spanish.test(t) && !/[ぁ-んァ-ン一-龥]/.test(t))) found.set(t, label);
  }
};
const routes = ['#/', '#/coleccion', '#/coleccion?tab=packs', '#/coleccion/beyblade/1', '#/coleccion/pack/1', '#/inventario', '#/inventario/pieza/1', '#/mis-builds', '#/builds', '#/builds/1', '#/catalogo', '#/catalogo?tab=beyblades', '#/catalogo?tab=parts', '#/catalogo/producto/1', '#/catalogo/pieza/1', '#/catalogo/beyblade/1', '#/identificar', '#/competitivo', '#/mejores-compras', '#/actualizaciones', '#/historial', '#/estadisticas', '#/ajustes', '#/buscar?q=Hexa', '#/anadir', '#/anadir?tipo=single'];
for (const r of routes) { await go(r); await collect(r); }
for (const tab of [1, 2, 3]) { await go('#/competitivo'); await win.locator('.tab').nth(tab).click(); await win.waitForTimeout(1200); await collect('#/competitivo tab ' + tab); }
await go('#/builds?nueva=1'); await collect('editor build'); await win.keyboard.press('Escape');
await go('#/inventario'); await win.locator('.page-head .btn.primary').click(); await win.waitForTimeout(800); await collect('añadir piezas'); await win.keyboard.press('Escape');
console.log(`Textos sin traducir (${lang}): ${found.size}`);
for (const [t, r] of found) console.log(`  [${r}] ${t.slice(0, 120)}`);
await app.close();
