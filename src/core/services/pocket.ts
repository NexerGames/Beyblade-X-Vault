/**
 * "Versión de bolsillo": un único archivo HTML, sólo de consulta, para llevar la colección en el móvil.
 * Funciona sin conexión (las fotos del catálogo se cargan de internet sólo si hay conexión).
 * No ejecuta nada de la aplicación ni envía datos a ningún sitio.
 */
import fs from 'node:fs';
import type { Db } from '../db';
import { tc, getCoreLanguage } from '../i18n';
import { listBeyblades } from './collection';
import { listPieces } from './inventory';
import { listBuilds } from './builds';
import { latestOriginal } from './assembly';
import { KIND_LABEL, PRODUCT_TYPE_LABEL, STRATEGY_LABEL, kindFamily, type PartKind } from '../../shared/constants';

type Img = string | null;

/** Sólo imágenes remotas http(s) o miniaturas propias incrustadas. */
function imageFor(db: Db, imageId: number | null | undefined, url: string | null | undefined): Img {
  if (imageId) {
    const r = db.get<any>('SELECT thumb FROM images WHERE id = ?', imageId);
    if (r?.thumb) return 'data:image/jpeg;base64,' + Buffer.from(r.thumb).toString('base64');
  }
  if (url && /^https?:\/\//i.test(url)) return url;
  return null;
}

const slotLabel = (slot: string) => tc(KIND_LABEL[slot as PartKind] ?? slot);

export function pocketData(db: Db, appVersion: string) {
  const beyblades = listBeyblades(db, { sort: 'name' }).map((b) => {
    const orig = b.isOriginal ? null : latestOriginal(db, b.id);
    return {
      name: b.name,
      fav: b.favorite,
      img: imageFor(db, b.imageId, b.imageUrl),
      pack: [b.productCode, b.packName].filter(Boolean).join(' · ') || null,
      original: b.isOriginal,
      hasOriginal: b.hasOriginal,
      parts: b.current.map((c) => ({ slot: slotLabel(c.slot), name: c.partName })),
      factory: orig ? orig.components.map((c) => ({ slot: slotLabel(c.slot), name: c.partName })) : null,
    };
  });

  // Inventario agrupado por pieza (no por unidad física).
  const byPart = new Map<number, { name: string; kind: string; family: string; img: Img; total: number; free: number; mounted: string[]; damaged: number }>();
  for (const p of listPieces(db)) {
    let g = byPart.get(p.partId);
    if (!g) {
      g = { name: p.partName, kind: slotLabel(p.kind), family: kindFamily(p.kind), img: imageFor(db, p.partImageId, p.partImageUrl), total: 0, free: 0, mounted: [], damaged: 0 };
      byPart.set(p.partId, g);
    }
    g.total++;
    if (p.state === 'free') g.free++;
    if (p.state === 'damaged') g.damaged++;
    if (p.mountedBeybladeName) g.mounted.push(p.mountedBeybladeName);
  }
  const familyOrder = ['blade', 'ratchet', 'bit', 'other'];
  const pieces = [...byPart.values()].sort((a, b) => familyOrder.indexOf(a.family) - familyOrder.indexOf(b.family) || a.name.localeCompare(b.name));

  const builds = listBuilds(db).map((b) => ({
    name: b.name,
    fav: b.favorite,
    config: b.configText,
    strategy: tc(STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL] ?? b.strategy),
    wins: b.record.wins,
    losses: b.record.losses,
    draws: b.record.draws,
    missing: b.missingParts,
  }));

  const wishlist = db
    .all<any>(
      `SELECT p.name, p.product_code, p.product_type, p.image_id, p.image_url, pr.amount, pr.currency
       FROM wishlist w JOIN catalog_products p ON p.id = w.product_id
       LEFT JOIN product_prices pr ON pr.product_id = p.id
       ORDER BY w.added_at DESC`,
    )
    .map((r) => ({
      name: r.name as string,
      code: r.product_code as string | null,
      type: tc(PRODUCT_TYPE_LABEL[r.product_type as keyof typeof PRODUCT_TYPE_LABEL] ?? 'Otro producto'),
      img: imageFor(db, r.image_id, r.image_url),
      price: r.amount != null ? `${Number(r.amount).toFixed(2)} ${r.currency ?? ''}`.trim() : null,
    }));

  return { appVersion, exportedAt: new Date().toISOString(), lang: getCoreLanguage(), beyblades, pieces, builds, wishlist };
}

/** Escapa texto para HTML (sólo se usa en las partes fijas; los datos se pintan con textContent). */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function pocketHtml(db: Db, appVersion: string): string {
  const data = pocketData(db, appVersion);
  const t = {
    title: tc("Mi colección"),
    search: tc("Buscar…"),
    beyblades: tc("Beyblades"),
    pieces: tc("Piezas"),
    builds: tc("Builds"),
    wishlist: tc("Deseos"),
    factory: tc("De fábrica"),
    modified: tc("Modificado"),
    factoryWas: tc("De fábrica venía:"),
    free: tc("libres"),
    total: tc("en total"),
    damaged: tc("dañadas"),
    mountedIn: tc("Montada en:"),
    missing: tc("Te falta:"),
    record: tc("V {0} · D {1} · E {2}"),
    empty: tc("Nada por aquí todavía."),
    noResults: tc("Sin resultados."),
    exported: tc("Exportado el {0} desde Beyblade X Vault {1}. Sólo lectura: para cambiar algo, hazlo en el PC y vuelve a exportar."),
    families: { blade: tc("Blades"), ratchet: tc("Ratchets"), bit: tc("Bits"), other: tc("Otras") },
  };
  // JSON seguro dentro de <script type="application/json">: sin "<" literal (se lee con JSON.parse, no como código).
  const json = JSON.stringify({ data, t }).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="${esc(data.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#14161c">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(t.title)} · Beyblade X Vault</title>
<style>
:root{--bg:#f4f5f8;--card:#fff;--fg:#15171c;--muted:#6b7180;--line:#e3e5eb;--accent:#3b6cf6;--ok:#1f9d55;--warn:#c27c0e;--chip:#eef0f5}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--card:#191c23;--fg:#eceef3;--muted:#9097a6;--line:#2a2e38;--accent:#7a9cff;--ok:#4cc985;--warn:#f0b44c;--chip:#232733}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Hiragino Sans","Noto Sans CJK JP","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent}
.wrap{max-width:640px;margin:0 auto;padding:0 max(12px,env(safe-area-inset-right)) calc(76px + env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
header{position:sticky;top:0;z-index:5;background:var(--bg);padding:calc(10px + env(safe-area-inset-top)) 0 8px}
h1{font-size:20px;margin:0 0 8px;display:flex;align-items:baseline;gap:8px}
h1 small{font-size:13px;color:var(--muted);font-weight:500}
input[type=search]{width:100%;font-size:16px;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--fg);outline:none;-webkit-appearance:none;appearance:none}
input[type=search]:focus{border-color:var(--accent)}
.list{display:flex;flex-direction:column;gap:8px;margin-top:4px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;gap:10px;align-items:flex-start;min-width:0}
.img{flex:0 0 56px;width:56px;height:56px;border-radius:10px;background:var(--chip);overflow:hidden;display:flex;align-items:center;justify-content:center;color:var(--muted);font-weight:700;font-size:18px}
.img img{width:100%;height:100%;object-fit:contain}
.body{flex:1;min-width:0}
.name{font-weight:650;font-size:16px;overflow-wrap:anywhere}
.sub{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
.badge{display:inline-block;font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:999px;margin:4px 4px 0 0;background:var(--chip);color:var(--muted)}
.badge.ok{color:var(--ok)}.badge.warn{color:var(--warn)}
.parts{margin:6px 0 0;padding:0;list-style:none;display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:14px}
.parts dt{color:var(--muted);font-size:12.5px;padding-top:1px}
.parts dd{margin:0;overflow-wrap:anywhere}
.was{margin-top:6px;font-size:13px;color:var(--muted)}
.was b{color:var(--fg);font-weight:600}
.count{font-variant-numeric:tabular-nums;text-align:right;flex:0 0 auto;max-width:84px;font-size:12.5px;color:var(--muted)}
.count .ok{color:var(--ok);font-weight:600}
.count b{display:block;font-size:20px;color:var(--fg)}
.group{margin:14px 2px 2px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.empty{color:var(--muted);text-align:center;padding:40px 10px}
.fav::after{content:" ★";color:var(--warn)}
footer{color:var(--muted);font-size:12px;text-align:center;padding:18px 8px 4px}
nav{position:fixed;left:0;right:0;bottom:0;z-index:10;background:var(--card);border-top:1px solid var(--line);display:flex;justify-content:center;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
nav .in{display:flex;width:100%;max-width:640px}
nav button{flex:1;min-height:56px;border:0;background:none;color:var(--muted);font:inherit;font-size:12.5px;font-weight:600;padding:6px 2px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer}
nav button span{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}
nav button[aria-selected=true]{color:var(--accent)}
@media (min-width:700px){body{font-size:16px}.img{flex-basis:64px;width:64px;height:64px}}
</style>
</head>
<body>
<div class="wrap">
<header><h1>${esc(t.title)} <small id="count"></small></h1><input id="q" type="search" placeholder="${esc(t.search)}" autocomplete="off" enterkeyhint="search" aria-label="${esc(t.search)}"></header>
<main id="list" class="list"></main>
<footer id="foot"></footer>
</div>
<nav><div class="in" id="tabs" role="tablist"></div></nav>
<script type="application/json" id="vault-data">${json}</script>
<script>
(function(){
var P=JSON.parse(document.getElementById('vault-data').textContent),D=P.data,T=P.t;
var tabs=[['beyblades',D.beyblades],['pieces',D.pieces],['builds',D.builds],['wishlist',D.wishlist]];
var cur='beyblades',q='';
function el(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e}
function fmt(s){var a=arguments;return s.replace(/\\{(\\d+)\\}/g,function(m,i){return a[+i+1]})}
function norm(s){return (s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'')}
function img(src,name){var d=el('div','img');if(src){var i=new Image();i.loading='lazy';i.alt='';i.referrerPolicy='no-referrer';i.onerror=function(){d.textContent=(name||'?').charAt(0)};i.src=src;d.appendChild(i)}else d.textContent=(name||'?').charAt(0);return d}
function partsList(parts){var dl=el('dl','parts');parts.forEach(function(p){dl.appendChild(el('dt',null,p.slot));dl.appendChild(el('dd',null,p.name))});return dl}
function card(src,name,fav){var c=el('div','card');c.appendChild(img(src,name));var b=el('div','body');var n=el('div','name'+(fav?' fav':''),name);b.appendChild(n);c.appendChild(b);return [c,b]}
var render={
beyblades:function(x){var r=card(x.img,x.name,x.fav),b=r[1];if(x.pack)b.appendChild(el('div','sub',x.pack));
 if(x.hasOriginal)b.appendChild(el('span','badge '+(x.original?'ok':'warn'),x.original?T.factory:T.modified));
 if(x.parts.length)b.appendChild(partsList(x.parts));
 if(x.factory&&x.factory.length){var w=el('div','was',T.factoryWas+' ');w.appendChild(el('b',null,x.factory.map(function(p){return p.name}).join(' / ')));b.appendChild(w)}
 return r[0]},
pieces:function(x){var r=card(x.img,x.name),b=r[1];b.appendChild(el('div','sub',x.kind));
 if(x.mounted.length)b.appendChild(el('div','sub',T.mountedIn+' '+x.mounted.join(', ')));
 if(x.damaged)b.appendChild(el('span','badge warn',x.damaged+' '+T.damaged));
 var c=el('div','count');c.title=x.total+' '+T.total;c.appendChild(el('b',null,'×'+x.total));c.appendChild(el('span',x.free?'ok':null,x.free+' '+T.free));r[0].appendChild(c);return r[0]},
builds:function(x){var r=card(null,x.name,x.fav),b=r[1];r[0].removeChild(r[0].firstChild);b.appendChild(el('div','sub',x.config));
 b.appendChild(el('span','badge',x.strategy));if(x.wins+x.losses+x.draws)b.appendChild(el('span','badge ok',fmt(T.record,x.wins,x.losses,x.draws)));
 if(x.missing.length)b.appendChild(el('div','was',T.missing+' '+x.missing.join(', ')));return r[0]},
wishlist:function(x){var r=card(x.img,x.name),b=r[1];b.appendChild(el('div','sub',[x.code,x.type].filter(Boolean).join(' · ')));if(x.price)b.appendChild(el('span','badge',x.price));return r[0]}
};
function text(tab,x){if(tab==='beyblades')return [x.name,x.pack,x.parts.map(function(p){return p.name}).join(' ')].join(' ');if(tab==='pieces')return [x.name,x.kind,x.mounted.join(' ')].join(' ');if(tab==='builds')return [x.name,x.config,x.strategy].join(' ');return [x.name,x.code,x.type].join(' ')}
function draw(){var list=document.getElementById('list');list.textContent='';var items=tabs.filter(function(t){return t[0]===cur})[0][1];var nq=norm(q.trim());
 var shown=items.filter(function(x){return !nq||norm(text(cur,x)).indexOf(nq)>=0});
 document.getElementById('count').textContent=nq?shown.length+' / '+items.length:String(items.length);
 if(!shown.length){list.appendChild(el('div','empty',items.length?T.noResults:T.empty));return}
 var fam=null;shown.forEach(function(x){if(cur==='pieces'&&x.family!==fam){fam=x.family;list.appendChild(el('div','group',T.families[fam]||fam))}list.appendChild(render[cur](x))})}
var tb=document.getElementById('tabs');
tabs.forEach(function(t){var b=el('button');b.type='button';b.setAttribute('role','tab');b.appendChild(el('span',null,String(t[1].length)));b.appendChild(document.createTextNode(T[t[0]]));
 b.onclick=function(){cur=t[0];sel();draw();window.scrollTo(0,0)};b.dataset.tab=t[0];tb.appendChild(b)});
function sel(){[].forEach.call(tb.children,function(b){b.setAttribute('aria-selected',String(b.dataset.tab===cur))})}
document.getElementById('q').addEventListener('input',function(e){q=e.target.value;draw()});
var d=new Date(D.exportedAt);document.getElementById('foot').textContent=fmt(T.exported,d.toLocaleString(D.lang),'v'+D.appVersion);
sel();draw();
})();
</script>
</body>
</html>
`;
}

export function exportPocket(db: Db, file: string, appVersion: string) {
  fs.writeFileSync(file, pocketHtml(db, appVersion), 'utf8');
  return { file, bytes: fs.statSync(file).size };
}
