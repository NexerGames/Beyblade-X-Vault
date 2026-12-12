import { describe, expect, it } from 'vitest';
import { memDb, partId, registerWizard } from './helpers';
import { parseBeybladePage, parseCodes, parsePartPage, parseProductPage, productUid, sharesWord, typeFromText } from '../src/core/sync/fandom';
import { parseLineup } from '../src/core/sync/takaratomy';
import { normalizePrice, parseWikiDate, plain, imageFileName, imageTabs, infobox } from '../src/core/sync/wikitext';
import { runSync, acceptStaged, listStaging, rejectStaged, stagingCounts, BUILTIN_SOURCES, importCatalog, fillContentsByJpName, importSeed } from '../src/core/sync/engine';
import { registerPack, getBeyblade } from '../src/core/services/collection';
import { compareConfigs } from '../src/core/services/assembly';
import { listProducts, getProduct, updatePart } from '../src/core/services/catalog';
import { csvToCatalog, validateCatalogFile, exportCatalog } from '../src/core/catalog/catalogFile';
import type { FetchLike } from '../src/core/sync/http';

// Wikitexto de ejemplo con la estructura real de las fichas del Beyblade Wiki (recortado).
const BEY_PAGE = `{{Beyblade Infobox
|Image = WizardArrow 4-60N.jpeg
|JPName=ウィザードアロー{{Ruby|4-60|フォーシクスティー}}{{Ruby|N|ニードル}}
|AKA=WizardArrow Four Sixty Needle<br>Arrow Wizard 4-60N (Hasbro)
|ProductCode=BX-08 (Takara Tomy)<br>G0196 (Hasbro)
|Type=Defense
|SpinDirection=Right-Spin
|Price=3960円
|System=Basic Line
|Series=Beyblade X
|ReleaseJP=July 15th, 2023
|ReleaseUS=June 1st, 2024
|BladeX=WizardArrow
|Ratchet=4-60
|Bit=Needle
}}'''WizardArrow 4-60N''' is a Defense Type Beyblade released by [[Takara Tomy]]. It was released as a part of the [[3on3 Deck Set]] in Japan on July 15th, 2023 for 3960円. It later debuted in western countries as '''Arrow Wizard 4-60N''' as part of the [[Chain Incendio and Arrow Wizard Dual Pack]] released by [[Hasbro]] for USD$14.99 in the United States.

==Blade - WizardArrow==
`;

const CX_PAGE = `{{Beyblade Infobox
|Image1 = DranBrave S6-60V.png
|ProductCode=CX-01 (Takara Tomy)<br>G1677 (Hasbro)
|AKA=DranBrave Slash Six Sixty Vortex<br>Courage Dran S 6-60V ([[Hasbro]])
|System=Custom Line
|Series=Beyblade X
|ReleaseJP=March 29th, 2025
|LockChip=Dran
|MainBlade=Brave
|AssistBlade=Slash
|Ratchet=6-60
|Bit=Vortex
}}'''DranBrave S6-60V''' is an Attack Type Beyblade released by [[Takara Tomy]]. It was released as a Starter in Japan on March 29th, 2025 for 2200円.
`;

const PART_PAGE = `{{Part Infobox
|Image=BitNeedle.png
|Name=Needle
|AKA=N
|ProductCode=BX-04 (Takara Tomy)<br>F9581 (Hasbro)
|Classification=Bit
|Type=Defense
|Weight=2.0 grams
|System=Basic Line
|Series=Beyblade X (Season 1)
|ReleaseJP=July 15th, 2023
|AttackStat=10
|DefenseStat=50
}}<onlyinclude>'''Needle''' or '''N''' is a Defense Type Bit that features a conical sharp tip.</onlyinclude>`;

const RB_PAGE = `{{Product Infobox
|Image=X Random Booster Vol. 1 Box.jpeg
|Name=Random Booster Vol. 1
|ProductCode=BX-14
|ProductType=Random Booster
|Price=1400円
|Series=Beyblade X (Season 1)
|ReleaseJP=September 9th, 2023
}}Text.
==Assortment==
*BX-14 01: [[SharkEdge 3-60LF|'''SharkEdge''' 3-60'''LF''']] (Prize)
*BX-14 02: [[WizardArrow 4-60N]]
==Breakdown==
** 3 [[SharkEdge 3-60LF]]
`;

const SHARK_PAGE = `{{Beyblade Infobox
|ProductCode=BX-14 01 (Takara Tomy)
|System=Basic Line
|Series=Beyblade X
|BladeX=SharkEdge
|Ratchet=3-60
|Bit=Low Flat
}}It was released as part of [[Random Booster Vol. 1 (Beyblade X)]] in Japan.`;

describe('Analizador de fichas del wiki', () => {
  it('lee una ficha de Beyblade BX con códigos de ambas marcas', () => {
    const r = parseBeybladePage('WizardArrow 4-60N', BEY_PAGE)!;
    expect(r.rec.parts).toEqual({ blade: 'blade:wizardarrow', ratchet: 'ratchet:4-60', bit: 'bit:needle' });
    expect(r.rec.westernName).toBe('Arrow Wizard 4-60N');
    expect(r.rec.jpName).toBe('ウィザードアロー4-60N');
    expect(r.rec.system).toBe('BX');
    expect(r.codes).toEqual([
      { code: 'BX-08', variant: null, brand: 'takara_tomy' },
      { code: 'G0196', variant: null, brand: 'hasbro' },
    ]);
    expect(r.ttPack.title).toBe('3on3 Deck Set');
    expect(r.westPack.title).toBe('Chain Incendio and Arrow Wizard Dual Pack');
    expect(r.westPack.type).toBe('dual_pack');
    expect(r.releaseJp).toBe('2023-07-15');
    expect(r.rec.incomplete).toBe(false);
  });

  it('lee una ficha Custom Line (CX)', () => {
    const r = parseBeybladePage('DranBrave S6-60V', CX_PAGE)!;
    expect(r.rec.parts).toEqual({ lock_chip: 'lock_chip:dran', main_blade: 'main_blade:brave', assist_blade: 'assist_blade:slash', ratchet: 'ratchet:6-60', bit: 'bit:vortex' });
    expect(r.rec.westernName).toBe('Courage Dran S 6-60V');
    expect(r.ttPack.type).toBe('starter');
    expect(r.rec.system).toBe('CX');
  });

  it('lee piezas y productos', () => {
    const p = parsePartPage('Bit - Needle', PART_PAGE)!;
    expect(p.rec).toMatchObject({ uid: 'bit:needle', kind: 'bit', name: 'Needle', abbreviation: 'N', weightG: 2, stats: { attack: 10, defense: 50 } });
    expect(p.rec.description).toContain('conical');
    const rb = parseProductPage('Random Booster Vol. 1 (Beyblade X)', RB_PAGE)!;
    expect(rb.type).toBe('random_booster');
    expect(rb.entries.slice(0, 2)).toEqual([
      { target: 'SharkEdge 3-60LF', variant: '01', only: null },
      { target: 'WizardArrow 4-60N', variant: '02', only: null },
    ]);
  });

  it('toma la primera imagen de una galería dentro de la ficha', () => {
    const page = BEY_PAGE.replace('|Image = WizardArrow 4-60N.jpeg', '|Image1 = <gallery>\nWizardArrow 4-60N.png|Producto\nOtra.png|Caja\n</gallery>\n|Image1Label = Product');
    const r = parseBeybladePage('WizardArrow 4-60N', page)!;
    expect(r.imageFile).toBe('WizardArrow 4-60N.png');
    expect(r.rec.parts.bit).toBe('bit:needle');
  });

  it('ignora reediciones mencionadas después del lanzamiento original', () => {
    const page = `{{Beyblade Infobox
|ProductCode=BX-02 (Takara Tomy)<br>F9583 (Hasbro)
|System=Basic Line
|Series=Beyblade X
|BladeX=HellsScythe
|Ratchet=4-60
|Bit=Taper
}}It is released by [[Takara Tomy]]. It was released as a Starter in Japan on June 10th, 2023. It later debuted as '''Scythe Incendio 4-60T''' in a Starter Pack released by [[Hasbro]].

The HellsScythe Blade would later get a Version 2.0 release, which released in Japan as a part of the CX-20 [[Customize Set C]].`;
    const r = parseBeybladePage('HellsScythe 4-60T', page)!;
    expect(r.ttPack).toMatchObject({ title: null, type: 'starter' });
    expect(r.westPack).toMatchObject({ title: null, type: 'starter' });
  });

  it('los códigos -00 no se tratan como únicos', () => {
    expect(productUid('takara_tomy', 'BX-00', 'Spinosaurus and Quetzalcoatlus Multipack Set')).toBe('takara_tomy:BX-00:spinosaurus-and-quetzalcoatlus-multipack-set');
    expect(productUid('takara_tomy', 'BX-01', 'x')).toBe('takara_tomy:BX-01');
  });

  it('utilidades de texto', () => {
    expect(parseCodes('BX-14 05 (Takara Tomy)')).toEqual([{ code: 'BX-14', variant: '05', brand: 'takara_tomy' }]);
    expect(parseWikiDate('June 2025')).toBe('2025-06');
    expect(normalizePrice('2200円<br>USD$12.99')).toBe('¥2,200 / US$12.99');
    expect(plain("[[Hasbro|Hasbro]] '''X'''<br>Y")).toBe('Hasbro X\nY');
    expect(typeFromText('Infinity Starter Pack')).toBe('starter');
  });

  it('lee el listado oficial de Takara Tomy', () => {
    const html = `<ul><li class="mix starter atack seriesbx bx" data-release-date="1"> <a href="bx01.html"> <img src="_image/BX01_list.png" alt="BX-01"> <b>BX-01<span>ドランソード3-60F</span></b>
      <p class="category"><span>スターター</span></p><i>¥1,980（税込）</i> <i class="red">2023.7.15発売</i></a></li>
      <li class="mix tool" data-release-date="2"><a href="bx10.html"><b>BX-10<span>エクストリームスタジアム</span></b><p class="category"><span>ツール</span></p></a></li></ul>`;
    const items = parseLineup(html);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ code: 'BX-01', name: 'ドランソード3-60F', price: '¥1,980', releaseDate: '2023-07-15' });
    expect(items[0].image).toBe('https://beyblade.takaratomy.co.jp/beyblade-x/lineup/_image/BX01_list.png');
  });
});

/** Simula la API del wiki y la web oficial. */
function mockFetch(opts: { ttFails?: boolean; offline?: boolean; pages?: Record<string, string> } = {}): FetchLike {
  const pages: Record<string, string> = opts.pages ?? {
    'WizardArrow 4-60N': BEY_PAGE,
    'DranBrave S6-60V': CX_PAGE,
    'Bit - Needle': PART_PAGE,
    'Random Booster Vol. 1 (Beyblade X)': RB_PAGE,
    'SharkEdge 3-60LF': SHARK_PAGE,
  };
  const res = (status: number, body: string) => ({ ok: status < 400, status, text: async () => body });
  return async (url, init) => {
    if (opts.offline) throw new Error('getaddrinfo ENOTFOUND');
    if (init?.method === 'HEAD') return res(200, '');
    const u = new URL(url);
    if (u.hostname.includes('takaratomy')) {
      if (opts.ttFails) return res(503, 'down');
      return res(
        200,
        `<li class="mix starter seriesbx"><a href="bx08.html"><img src="_image/BX08.png"><b>BX-08<span>3on3デッキセット</span></b><p class="category"><span>セット</span></p><i>¥3,960（税込）</i><i class="red">2023.7.15発売</i></a></li>
         <li class="mix starter seriesux"><a href="ux99.html"><b>UX-99<span>ニューベイ</span></b><p class="category"><span>スターター</span></p><i>¥2,000（税込）</i></a></li>`,
      );
    }
    const p = u.searchParams;
    if (p.get('list') === 'allcategories') return res(200, JSON.stringify({ query: { allcategories: [{ category: 'Beyblade X Beyblades' }, { category: 'Beyblade X Parts' }, { category: 'Beyblade X Random Boosters' }, { category: 'Beyblade X episodes' }] } }));
    if (p.get('list') === 'categorymembers') {
      const cat = p.get('cmtitle');
      const map: Record<string, string[]> = {
        'Category:Beyblade X Beyblades': ['WizardArrow 4-60N', 'DranBrave S6-60V', 'SharkEdge 3-60LF'],
        'Category:Beyblade X Parts': ['Bit - Needle'],
        'Category:Beyblade X Random Boosters': ['Random Booster Vol. 1 (Beyblade X)'],
      };
      return res(200, JSON.stringify({ query: { categorymembers: (map[cat!] ?? []).map((title) => ({ title })) } }));
    }
    if (p.get('prop') === 'revisions') {
      const titles = p.get('titles')!.split('|');
      return res(200, JSON.stringify({ query: { pages: titles.map((t) => (pages[t] ? { title: t, revisions: [{ slots: { main: { content: pages[t] } } }] } : { title: t, missing: true })) } }));
    }
    if (p.get('prop') === 'imageinfo') {
      const titles = p.get('titles')!.split('|');
      return res(200, JSON.stringify({ query: { pages: titles.map((t) => ({ title: t, imageinfo: [{ url: 'https://img.example/' + encodeURIComponent(t), thumburl: 'https://img.example/thumb/' + encodeURIComponent(t) }] })) } }));
    }
    return res(404, '');
  };
}

describe('Sincronización del catálogo', () => {
  it('detecta productos nuevos, los deja pendientes y los aplica al aceptar', async () => {
    const db = memDb();
    const before = listProducts(db).length;
    const s = await runSync(db, { trigger: 'manual', fetch: mockFetch(), delayMs: 0 });
    expect(s.status).toBe('success');
    expect(s.staged.new).toBeGreaterThan(5);
    // Nada se aplica sin aprobación
    expect(listProducts(db).length).toBe(before);
    const pend = listStaging(db);
    const bx08 = pend.find((x) => x.uid === 'takara_tomy:BX-08' && x.sourceKey === 'beyblade_wiki')!;
    expect(bx08.title).toBe('3on3 Deck Set');
    const hasbro = pend.find((x) => x.uid === 'hasbro:G0196')!;
    expect(hasbro.title).toBe('Chain Incendio and Arrow Wizard Dual Pack');
    // Aceptar un producto arrastra sus dependencias (Beyblade y piezas)
    acceptStaged(db, [bx08.id]);
    const p = listProducts(db).find((x) => x.productCode === 'BX-08')!;
    const detail = getProduct(db, p.id);
    expect(detail.contents[0].beyblade!.parts.map((x) => x.name)).toEqual(['WizardArrow', '4-60', 'Needle']);
    expect(detail.contents[0].beyblade!.parts.find((x) => x.name === 'Needle')!.abbreviation).toBe('N');
    // Random Booster con variantes
    const rb = pend.find((x) => x.uid === 'takara_tomy:BX-14')!;
    acceptStaged(db, [rb.id]);
    const rbp = getProduct(db, listProducts(db).find((x) => x.productCode === 'BX-14')!.id);
    expect(rbp.product.productType).toBe('random_booster');
    expect(rbp.contents.map((c) => c.variantCode)).toEqual(['01', '02']);
    expect(rbp.contents.every((c) => c.isRandom)).toBe(true);
  });

  it('el producto solo-oficial queda pendiente de verificar y no duplica productos existentes', async () => {
    const db = memDb();
    await runSync(db, { trigger: 'manual', fetch: mockFetch(), delayMs: 0 });
    const r = engineAcceptAll(db);
    expect(r).toBeGreaterThan(0);
    const ux99 = listProducts(db).find((x) => x.productCode === 'UX-99')!;
    expect(ux99.verification).toBe('pending');
    const bx08 = listProducts(db).filter((x) => x.productCode === 'BX-08' && x.brandId === 1);
    expect(bx08).toHaveLength(1);
    expect(bx08[0].jpName).toBe('3on3デッキセット');
    expect(bx08[0].name).toBe('3on3 Deck Set');
    // Una segunda actualización idéntica no propone cambios
    const s2 = await runSync(db, { trigger: 'manual', fetch: mockFetch(), delayMs: 0 });
    expect(s2.staged.new + s2.staged.modified).toBe(0);
  });

  it('si una fuente falla, las demás siguen y el estado es parcial', async () => {
    const db = memDb();
    const s = await runSync(db, { trigger: 'manual', fetch: mockFetch({ ttFails: true }), delayMs: 0 });
    expect(s.status).toBe('partial');
    expect(s.sources.find((x) => x.key === 'takaratomy_official')!.status).toBe('failed');
    expect(s.sources.find((x) => x.key === 'beyblade_wiki')!.status).toBe('ok');
    expect(stagingCounts(db).new).toBeGreaterThan(0);
  });

  it('sin Internet no rompe nada', async () => {
    const db = memDb();
    registerWizard(db, registerPack);
    const before = JSON.stringify(db.all('SELECT * FROM physical_pieces'));
    const s = await runSync(db, { trigger: 'manual', fetch: mockFetch({ offline: true }), delayMs: 0 });
    expect(s.status).toBe('offline');
    expect(stagingCounts(db).total).toBe(0);
    expect(JSON.stringify(db.all('SELECT * FROM physical_pieces'))).toBe(before);
  });

  it('aplicar una actualización no toca la colección ni los montajes originales', async () => {
    const db = memDb();
    const w = registerWizard(db, registerPack).beybladeIds[0];
    const snapshot = () =>
      JSON.stringify([
        db.all('SELECT * FROM collection_packs'),
        db.all('SELECT * FROM collection_beyblades'),
        db.all('SELECT * FROM physical_pieces'),
        db.all('SELECT * FROM original_configuration_components'),
        db.all('SELECT * FROM current_configurations'),
      ]);
    const before = snapshot();
    await runSync(db, { trigger: 'manual', fetch: mockFetch(), delayMs: 0 });
    engineAcceptAll(db);
    expect(snapshot()).toBe(before);
    expect(getBeyblade(db, w).isOriginal).toBe(true);
  });

  it('los elementos editados por el usuario aparecen como conflicto y los rechazados no reaparecen', async () => {
    const db = memDb();
    await runSync(db, { trigger: 'manual', fetch: mockFetch(), delayMs: 0 });
    engineAcceptAll(db);
    const needle = partId(db, 'bit:needle');
    updatePart(db, needle, { description: 'Mi descripción' });
    const pages = {
      'Bit - Needle': PART_PAGE.replace('conical sharp tip', 'conical tip (updated)'),
    };
    await runSync(db, { trigger: 'manual', fetch: mockFetch({ pages }), delayMs: 0 });
    const c = listStaging(db).find((x) => x.uid === 'bit:needle')!;
    expect(c.changeType).toBe('conflict');
    rejectStaged(db, [c.id]);
    await runSync(db, { trigger: 'manual', fetch: mockFetch({ pages }), delayMs: 0 });
    expect(listStaging(db).find((x) => x.uid === 'bit:needle')).toBeUndefined();
    expect(db.get<any>('SELECT description FROM catalog_parts WHERE id = ?', needle)!.description).toBe('Mi descripción');
  });

  it('las fuentes incluidas tienen identificador y URL', () => {
    expect(BUILTIN_SOURCES.map((s) => s.key)).toEqual(['beyblade_wiki', 'takaratomy_official']);
  });
});

function engineAcceptAll(db: any) {
  return acceptStaged(db, listStaging(db).map((s) => s.id)).applied;
}

describe('Importación manual del catálogo', () => {
  it('importa un CSV de catálogo', () => {
    const db = memDb();
    const csv = '﻿marca;codigo;producto;tipo_producto;beyblade;blade;ratchet;bit\nHasbro;F0001;Mi Starter;starter;Mi Bey 1-60F;WizardRod;1-60;Flat\n';
    const { file, issues } = csvToCatalog(csv);
    expect(issues).toEqual([]);
    const r = importCatalog(db, file!, 'mi.csv', 'apply');
    expect(r.applied).toBeGreaterThan(0);
    const p = listProducts(db).find((x) => x.productCode === 'F0001')!;
    expect(p.brandId).toBe(2);
    const d = getProduct(db, p.id);
    // WizardRod ya existía: se reutiliza, no se duplica
    expect(d.contents[0].beyblade!.parts.map((x) => x.name)).toEqual(['WizardRod', '1-60', 'Flat']);
    expect(Number(db.get<any>(`SELECT COUNT(*) n FROM catalog_parts WHERE kind = 'blade' AND name = 'WizardRod'`)!.n)).toBe(1);
  });

  it('valida el JSON y exporta/reimporta el catálogo', () => {
    const db = memDb();
    expect(validateCatalogFile({ format: 'otro' }).file).toBeNull();
    const bad = validateCatalogFile({ format: 'beyblade-x-vault-catalog', version: 1, parts: [{ kind: 'xx', name: 'a' }] });
    expect(bad.issues[0].message).toMatch(/kind/);
    const exp = exportCatalog(db);
    const db2 = memDb();
    const v = validateCatalogFile(JSON.parse(JSON.stringify(exp)));
    expect(v.file).not.toBeNull();
    const r = importCatalog(db2, v.file!, 'export.json', 'review');
    expect(r.staged.new).toBe(0);
  });
});

describe('Productos pendientes de verificar', () => {
  // Formato real de la página "Start Dash Set" del Beyblade Wiki (ficha "Beyblade Set Infobox").
  const SET_PAGE = `{{Beyblade Set Infobox
|Image=Start Dash Set Box.jpeg
|JPName=スタートダッシュセット
|ProductCode=BX-07
|Price=5720円
|System=Basic Line
|Series=Beyblade X
|ReleaseJP=July 15th, 2023
}}The '''Start Dash Set''' is a Set released as part of the ''[[Beyblade X]]'' series.

==Contents==
* [[DranSword 3-60F]] (Special Ver.)
* [[Xtreme Stadium]] (Clear Ver.)
* [[String Launcher (Beyblade X)|String Launcher]] (Blue Ver.)

==Gallery==
<gallery>
Start Dash Set Contents.jpeg|Contents
</gallery>`;

  it('lee los sets con ficha "Beyblade Set Infobox" y su contenido', () => {
    const p = parseProductPage('Start Dash Set', SET_PAGE)!;
    expect(p).not.toBeNull();
    expect(p.codes.map((c) => c.code)).toEqual(['BX-07']);
    expect(p.entries.map((e) => e.target)).toEqual(['DranSword 3-60F', 'Xtreme Stadium', 'String Launcher (Beyblade X)']);
  });

  const ttProduct = (code: string, jpName: string, contents: any[] = []) =>
    ({ uid: `takara_tomy:${code}`, brand: 'takara_tomy', code, name: `${code} ${jpName}`, jpName, contents, incomplete: true }) as any;
  const wiki = (beyblades: any[], products: any[] = []) => ({ parts: [], beyblades, products, failures: [] }) as any;

  it('enlaza un producto oficial con su Beyblade sólo si el nombre japonés coincide exactamente y es único', () => {
    const db = memDb();
    const tt = { parts: [], beyblades: [], failures: [], products: [ttProduct('BX-05', 'ウィザードアロー4-80B'), ttProduct('BX-22', 'ドランソード3-60F エントリーパッケージ'), ttProduct('BX-99', 'ダブル')] } as any;
    const earlier = [
      wiki([
        { uid: 'bey:wizardarrow-4-80b', name: 'WizardArrow 4-80B', jpName: 'ウィザードアロー4-80B', parts: {} },
        { uid: 'bey:a', name: 'A', jpName: 'ダブル', parts: {} },
        { uid: 'bey:b', name: 'B', jpName: 'ダブル', parts: {} },
      ]),
    ];
    expect(fillContentsByJpName(db, tt, earlier)).toBe(1);
    expect(tt.products[0].contents).toEqual([{ beyblade: 'bey:wizardarrow-4-80b', quantity: 1, variant: null, random: false }]);
    expect(tt.products[0].incomplete).toBe(false);
    // Nombre distinto (paquete con lanzador) o ambiguo (dos Beyblades): no se adivina.
    expect(tt.products[1].contents).toEqual([]);
    expect(tt.products[2].contents).toEqual([]);
  });

  it('si el wiki ya describe el producto, manda el wiki', () => {
    const db = memDb();
    const tt = { parts: [], beyblades: [], failures: [], products: [ttProduct('BX-03', 'ウィザードアロー4-80B')] } as any;
    const earlier = [wiki([{ uid: 'bey:wizardarrow-4-80b', name: 'WizardArrow 4-80B', jpName: 'ウィザードアロー4-80B', parts: {} }], [ttProduct('BX-03', 'x', [{ beyblade: 'bey:wizardarrow-4-80b' }])])];
    expect(fillContentsByJpName(db, tt, earlier)).toBe(0);
  });
});

describe('Lanzadores, estadios y packs con contenido por código', () => {
  it('ignora páginas de lanzadores y estadios, pero no los "Set" o "Pack" que los incluyen', () => {
    const ib = (code: string) => `{{Product Infobox\n|ProductCode=${code}\n|Series=Beyblade X\n}}\n==Contents==\n* [[DranSword 3-60F]]\n`;
    expect(parseProductPage('Entry Launcher (Beyblade X)', ib('BX-22'))).toBeNull();
    expect(parseProductPage('Xtreme Stadium', ib('BX-10'))).toBeNull();
    expect(parseProductPage('Clip & Rip Launcher Set', ib('G2350'))).not.toBeNull();
    expect(parseProductPage('Deluxe String Launcher 2-Pack', ib('G2951'))).not.toBeNull();
  });

  it('respeta las líneas "(código Only)" de las páginas con varios productos', () => {
    const p = parseProductPage(
      'Beyblade X Bundle Pack',
      `{{Product Infobox\n|ProductCode=D4730<br>D4744\n|Series=Beyblade X\n}}\n==Contents==\n*[[Beystadium (2024)]]\n*[[Sword Dran 3-60F]] Starter Pack (D4730 Only)\n*[[Arrow Wizard 4-80B]] Starter Pack (D4744 Only)\n`,
    )!;
    expect(p.entries.map((e) => [e.target, e.only])).toEqual([
      ['Beystadium (2024)', null],
      ['Sword Dran 3-60F', 'D4730'],
      ['Arrow Wizard 4-80B', 'D4744'],
    ]);
  });
});

describe('Imágenes de las fichas del wiki', () => {
  it('lee nombres de archivo con comentarios o en formato [[File:…]]', () => {
    expect(imageFileName('LeonFang T4-60A.jpg<!-- antigua: x.png -->')).toBe('LeonFang T4-60A.jpg');
    expect(imageFileName('[[File:CobaltDrake 9-60R.png|200px]]')).toBe('CobaltDrake 9-60R.png');
    expect(imageFileName('<tabber>')).toBeNull();
  });
  it('lee las pestañas de imagen y no rompe el resto de la ficha', () => {
    const t = `{{Product Infobox\n|Image=<tabber>\n|-| D4730=[[File:Scythe and Sword.png]]\n|-| D4744=[[File:Arrow and Shield.png]]\n</tabber>\n|ProductCode=D4730<br>D4744\n|Series=Beyblade X\n}}`;
    expect(imageTabs(t)).toEqual([
      { label: 'D4730', file: 'Scythe and Sword.png' },
      { label: 'D4744', file: 'Arrow and Shield.png' },
    ]);
    const ib = infobox(t, 'Product Infobox')!;
    expect(ib.Image).toBe('Scythe and Sword.png');
    expect(ib.ProductCode).toBe('D4730<br>D4744');
    expect(ib.Series).toBe('Beyblade X');
  });
  it('un código comentado en la ficha no cuenta', () => {
    const ib = infobox(`{{Beyblade Infobox\n|ProductCode=G3063<!-- (Hasbro)<br>BX-00 (Takara Tomy)-->\n|Series=Beyblade X\n}}`, 'Beyblade Infobox')!;
    expect(ib.ProductCode.trim()).toBe('G3063');
  });
});

describe('Piezas renombradas en el wiki', () => {
  it('sigue la redirección sólo si es la misma pieza con otro nombre', () => {
    for (const [a, b] of [['BearScratch', 'Savage Bear'], ['MammothTusk', 'Tusk Mammoth'], ['CrocoCrunch', 'Bite Croc'], ['Antlers', 'Antler'], ['BisonValor', 'Valor Bison']]) expect(sharesWord(a, b)).toBe(true);
    // Piezas de colaboraciones que el wiki redirige a su molde base: son piezas distintas.
    for (const [a, b] of [['Mosasaurus', 'TriceraSpiky'], ['Quetzalcoatlus', 'Talon Ptera'], ['Snowtrooper', 'Stormtrooper'], ['T. Rex', 'TyrannoBeat']]) expect(sharesWord(a, b)).toBe(false);
  });
});

describe('Piezas duplicadas por un renombrado del wiki', () => {
  it('pasa tus piezas físicas a la pieza correcta sin tocar el montaje original', () => {
    const db = memDb();
    const cat = (parts: any[], merged?: any[]) => ({ format: 'beyblade-x-vault-catalog', version: 1, parts, beyblades: [], products: [], mergedParts: merged }) as any;
    importSeed(db, cat([{ uid: 'blade:bearscratch', kind: 'blade', name: 'BearScratch', incomplete: true }, { uid: 'ratchet:5-60', kind: 'ratchet', name: '5-60' }, { uid: 'bit:flat', kind: 'bit', name: 'Flat' }]));
    const old = partId(db, 'blade:bearscratch');
    const { beybladeIds } = registerPack(db, { name: 'Mi pack', brandId: 2, beyblades: [{ name: 'Bear Scratch 5-60F', parts: { blade: old, ratchet: partId(db, 'ratchet:5-60'), bit: partId(db, 'bit:flat') } }] }) as any;
    importSeed(db, cat([{ uid: 'blade:savage-bear', kind: 'blade', name: 'Savage Bear' }], [{ from: 'blade:bearscratch', to: 'blade:savage-bear' }]));
    const target = partId(db, 'blade:savage-bear');
    expect(db.get<any>('SELECT COUNT(*) n FROM physical_pieces WHERE part_id = ?', old).n).toBe(0);
    expect(db.get<any>('SELECT COUNT(*) n FROM physical_pieces WHERE part_id = ?', target).n).toBe(1);
    // El original conserva lo registrado y la comparación lo da por la misma pieza.
    expect(db.get<any>(`SELECT COUNT(*) n FROM original_configuration_components WHERE part_id = ?`, old).n).toBe(1);
    const beyId = beybladeIds?.[0] ?? db.get<any>('SELECT id FROM collection_beyblades LIMIT 1').id;
    const cmp = compareConfigs(db, beyId);
    expect(cmp.slots.find((s: any) => s.slot === 'blade')!.status).not.toBe('different');
    expect(db.get<any>(`SELECT COUNT(*) n FROM history_events WHERE action = 'catalog_merge'`).n).toBe(1);
    // Volver a importar no repite nada.
    importSeed(db, cat([], [{ from: 'blade:bearscratch', to: 'blade:savage-bear' }]));
    expect(db.get<any>(`SELECT COUNT(*) n FROM history_events WHERE action = 'catalog_merge'`).n).toBe(1);
  });
});
