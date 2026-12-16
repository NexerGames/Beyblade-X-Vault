/**
 * "Versión de bolsillo": un único archivo HTML, sólo de consulta, para llevar la colección en el móvil.
 * Funciona sin conexión y sin scripts (las fotos del catálogo se cargan de internet sólo si hay conexión).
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

/** Escapa texto para HTML. Todos los datos del usuario pasan por aquí. */
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Texto normalizado para la búsqueda (minúsculas, sin acentos). */
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fmt = (s: string, ...a: unknown[]) => s.replace(/\{(\d+)\}/g, (_m, i) => String(a[Number(i)] ?? ''));

/**
 * Todo el contenido va ya escrito en el HTML, así que se ve aunque el visor no ejecute scripts
 * (vista previa del iPhone, visores de WhatsApp/Telegram...). El script sólo añade pestañas y buscador.
 */
export function pocketHtml(db: Db, appVersion: string): string {
  const data = pocketData(db, appVersion);
  const T = {
    title: tc("Mi colección"),
    search: tc("Buscar…"),
    factory: tc("De fábrica"),
    modified: tc("Modificado"),
    factoryWas: tc("De fábrica venía:"),
    free: tc("libres"),
    total: tc("en total"),
    damaged: tc("dañadas"),
    mountedIn: tc("Montada en:"),
    missing: tc("Te falta:"),
    empty: tc("Nada por aquí todavía."),
    noResults: tc("Sin resultados."),
    families: { blade: tc("Blades"), ratchet: tc("Ratchets"), bit: tc("Bits"), other: tc("Otras") } as Record<string, string>,
  };

  const thumb = (src: Img, name: string) =>
    `<div class="img">${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-i="${esc((name || '?').charAt(0))}">` : esc((name || '?').charAt(0))}</div>`;
  const card = (q: string, inner: string, img?: string) => `<div class="card" data-q="${esc(norm(q))}">${img ?? ''}<div class="body">${inner}</div></div>`;
  const nameLine = (name: string, fav?: boolean) => `<div class="name${fav ? ' fav' : ''}">${esc(name)}</div>`;
  const partsList = (parts: { slot: string; name: string }[]) => `<dl class="parts">${parts.map((p) => `<dt>${esc(p.slot)}</dt><dd>${esc(p.name)}</dd>`).join('')}</dl>`;

  const beyblades = data.beyblades.map((x) =>
    card(
      [x.name, x.pack, ...x.parts.map((p) => p.name)].join(' '),
      nameLine(x.name, x.fav) +
        (x.pack ? `<div class="sub">${esc(x.pack)}</div>` : '') +
        (x.hasOriginal ? `<span class="badge ${x.original ? 'ok' : 'warn'}">${esc(x.original ? T.factory : T.modified)}</span>` : '') +
        (x.parts.length ? partsList(x.parts) : '') +
        (x.factory?.length ? `<div class="was">${esc(T.factoryWas)} <b>${esc(x.factory.map((p) => p.name).join(' / '))}</b></div>` : ''),
      thumb(x.img, x.name),
    ),
  );

  const pieces: string[] = [];
  let family = '';
  for (const x of data.pieces) {
    if (x.family !== family) {
      family = x.family;
      pieces.push(`<div class="group">${esc(T.families[family] ?? family)}</div>`);
    }
    pieces.push(
      card(
        [x.name, x.kind, ...x.mounted].join(' '),
        nameLine(x.name) +
          `<div class="sub">${esc(x.kind)}</div>` +
          (x.mounted.length ? `<div class="sub">${esc(T.mountedIn)} ${esc(x.mounted.join(', '))}</div>` : '') +
          (x.damaged ? `<span class="badge warn">${x.damaged} ${esc(T.damaged)}</span>` : ''),
        thumb(x.img, x.name),
      ).replace(/<\/div><\/div>$/, `</div><div class="count" title="${x.total} ${esc(T.total)}"><b>×${x.total}</b><span${x.free ? ' class="ok"' : ''}>${x.free} ${esc(T.free)}</span></div></div>`),
    );
  }

  const builds = data.builds.map((x) =>
    card(
      [x.name, x.config, x.strategy].join(' '),
      nameLine(x.name, x.fav) +
        `<div class="sub">${esc(x.config)}</div>` +
        `<span class="badge">${esc(x.strategy)}</span>` +
        (x.wins + x.losses + x.draws ? `<span class="badge ok">${esc(fmt(tc("V {0} · D {1} · E {2}"), x.wins, x.losses, x.draws))}</span>` : '') +
        (x.missing.length ? `<div class="was">${esc(T.missing)} ${esc(x.missing.join(', '))}</div>` : ''),
    ),
  );

  const wishlist = data.wishlist.map((x) =>
    card(
      [x.name, x.code, x.type].join(' '),
      nameLine(x.name) + `<div class="sub">${esc([x.code, x.type].filter(Boolean).join(' · '))}</div>` + (x.price ? `<span class="badge">${esc(x.price)}</span>` : ''),
      thumb(x.img, x.name),
    ),
  );

  const sections: [string, string, number, string[]][] = [
    ['beyblades', tc("Beyblades"), data.beyblades.length, beyblades],
    ['pieces', tc("Piezas"), data.pieces.length, pieces],
    ['builds', tc("Builds"), data.builds.length, builds],
    ['wishlist', tc("Deseos"), data.wishlist.length, wishlist],
  ];
  let when = data.exportedAt.slice(0, 16).replace('T', ' ');
  try {
    when = new Date(data.exportedAt).toLocaleString(data.lang);
  } catch {
    /* sin ICU completo: fecha ISO */
  }
  const footer = fmt(tc("Exportado el {0} desde Beyblade X Vault {1}. Sólo lectura: para cambiar algo, hazlo en el PC y vuelve a exportar."), when, 'v' + data.appVersion);

  return `<!DOCTYPE html>
<html lang="${esc(data.lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0f1115">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${esc(T.title)} · Beyblade X Vault</title>
<style>
:root{--bg:#0f1115;--card:#191c23;--fg:#eceef3;--muted:#9097a6;--line:#2a2e38;--accent:#7a9cff;--ok:#4cc985;--warn:#f0b44c;--chip:#232733;color-scheme:dark}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%;background:var(--bg)}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Hiragino Sans","Noto Sans CJK JP","Microsoft YaHei",sans-serif;-webkit-tap-highlight-color:transparent}
.wrap{max-width:640px;margin:0 auto;padding:0 max(12px,env(safe-area-inset-right)) calc(20px + env(safe-area-inset-bottom)) max(12px,env(safe-area-inset-left))}
.js .wrap{padding-bottom:calc(76px + env(safe-area-inset-bottom))}
header{padding:calc(10px + env(safe-area-inset-top)) 0 8px}
.js header{position:sticky;top:0;z-index:5;background:var(--bg)}
h1{font-size:20px;margin:0;display:flex;align-items:baseline;gap:8px}
h1 small{font-size:13px;color:var(--muted);font-weight:500}
h2{font-size:17px;margin:22px 2px 8px;display:flex;align-items:baseline;gap:8px}
h2 small{font-size:13px;color:var(--muted);font-weight:500}
input[type=search]{display:none;width:100%;margin-top:8px;font-size:16px;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--fg);outline:none;-webkit-appearance:none;appearance:none}
.js input[type=search]{display:block}
input[type=search]:focus{border-color:var(--accent)}
.list{display:flex;flex-direction:column;gap:8px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:10px;display:flex;gap:10px;align-items:flex-start;min-width:0}
.img{flex:0 0 56px;width:56px;height:56px;border-radius:10px;background:var(--chip);overflow:hidden;display:flex;align-items:center;justify-content:center;color:var(--muted);font-weight:700;font-size:18px}
.img img{width:100%;height:100%;object-fit:contain}
.body{flex:1;min-width:0}
.name{font-weight:650;font-size:16px;overflow-wrap:anywhere}
.sub{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
.badge{display:inline-block;font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:999px;margin:4px 4px 0 0;background:var(--chip);color:var(--muted)}
.badge.ok{color:var(--ok)}.badge.warn{color:var(--warn)}
.parts{margin:6px 0 0;display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:14px}
.parts dt{color:var(--muted);font-size:12.5px;padding-top:1px}
.parts dd{margin:0;overflow-wrap:anywhere}
.was{margin-top:6px;font-size:13px;color:var(--muted)}
.was b{color:var(--fg);font-weight:600}
.count{font-variant-numeric:tabular-nums;text-align:right;flex:0 0 auto;max-width:84px;font-size:12.5px;color:var(--muted)}
.count b{display:block;font-size:20px;color:var(--fg)}
.count .ok{color:var(--ok);font-weight:600}
.group{margin:12px 2px 0;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
.empty{color:var(--muted);text-align:center;padding:30px 10px}
.fav::after{content:" ★";color:var(--warn)}
footer{color:var(--muted);font-size:12px;text-align:center;padding:18px 8px 4px}
nav{display:none}
.js nav{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:10;background:var(--card);border-top:1px solid var(--line);justify-content:center;padding:0 env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
nav .in{display:flex;width:100%;max-width:640px}
nav button{flex:1;min-height:56px;border:0;background:none;color:var(--muted);font:inherit;font-size:12.5px;font-weight:600;padding:6px 2px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer}
nav button span{font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}
nav button[aria-selected=true]{color:var(--accent)}
.js h2,.js section:not(.on),.hide{display:none!important}
@media (min-width:700px){body{font-size:16px}.img{flex-basis:64px;width:64px;height:64px}}
</style>
<script>
document.documentElement.className='js';
// Foto que no carga (sin conexión): se muestra la inicial.
addEventListener('error',function(e){var i=e.target;if(i&&i.tagName==='IMG'&&i.parentNode){i.parentNode.textContent=i.getAttribute('data-i')||'?'}},true);
</script>
</head>
<body>
<div class="wrap">
<header><h1>${esc(T.title)} <small id="count"></small></h1><input id="q" type="search" placeholder="${esc(T.search)}" autocomplete="off" enterkeyhint="search" aria-label="${esc(T.search)}"></header>
<main>
${sections
  .map(
    ([key, label, n, items]) =>
      `<section id="s-${key}" data-tab="${key}" data-label="${esc(label)}" data-n="${n}">\n<h2>${esc(label)} <small>${n}</small></h2>\n<div class="list">\n${items.join('\n')}\n</div>\n<div class="empty"${n ? ' hidden' : ''}>${esc(T.empty)}</div>${n ? `<div class="empty nores" hidden>${esc(T.noResults)}</div>` : ''}\n</section>`,
  )
  .join('\n')}
</main>
<footer>${esc(footer)}</footer>
</div>
<nav><div class="in" id="tabs" role="tablist"></div></nav>
<script>
(function(){
var secs=[].slice.call(document.querySelectorAll('section')),tb=document.getElementById('tabs'),qi=document.getElementById('q'),cur=secs[0];
function norm(s){return (s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'')}
function draw(){
 var q=norm(qi.value.trim());
 secs.forEach(function(s){s.className=s===cur?'on':''});
 [].forEach.call(tb.children,function(b){b.setAttribute('aria-selected',String(b.getAttribute('data-tab')===cur.getAttribute('data-tab')))});
 var list=cur.querySelector('.list'),shown=0,lastGroup=null,groupHas=false;
 [].forEach.call(list.children,function(el){
  if(el.className==='group'||el.className==='group hide'){if(lastGroup)lastGroup.className=groupHas?'group':'group hide';lastGroup=el;groupHas=false;return}
  var ok=!q||el.getAttribute('data-q').indexOf(q)>=0;el.className=ok?'card':'card hide';if(ok){shown++;groupHas=true}
 });
 if(lastGroup)lastGroup.className=groupHas?'group':'group hide';
 var n=+cur.getAttribute('data-n'),nr=cur.querySelector('.nores');if(nr)nr.hidden=!(n&&!shown);
 document.getElementById('count').textContent=q?shown+' / '+n:String(n);
}
secs.forEach(function(s){var b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.setAttribute('data-tab',s.getAttribute('data-tab'));
 var c=document.createElement('span');c.textContent=s.getAttribute('data-n');b.appendChild(c);b.appendChild(document.createTextNode(s.getAttribute('data-label')));
 b.onclick=function(){cur=s;draw();scrollTo(0,0)};tb.appendChild(b)});
qi.addEventListener('input',draw);
draw();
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
