import { describe, expect, it } from 'vitest';
import { memDb, partId } from './helpers';
import { storeMeta } from '../src/core/competitive/service';
import { bestBuys, partMetaShares, setProductPrice, setWished } from '../src/core/competitive/buys';
import { importSeed } from '../src/core/sync/engine';
import { registerPack } from '../src/core/services/collection';
import type { MetaFetchResult } from '../src/core/competitive/beywatch';

// Meta de prueba: 100 combinaciones en el top 3.
//  WizardRod 5-70 Ball  -> 40 top cuts   (WizardRod 50 %, 5-70 40 %, Ball 40 %)
//  WizardRod 9-60 Hexa  -> 10 top cuts   (9-60 10 %, Hexa 10 %)
//  SharkEdge 3-60 LF    ->  5 top cuts   (SharkEdge, 3-60, LF 5 %)
const P = (slot: any, name: string) => ({ slot, name, nameHasbro: null, shortName: null, type: null });
const META: MetaFetchResult = {
  periods: [
    {
      period: '90d',
      scope: { tournaments: 30, entries: 90, comboSlots: 100 },
      combos: [
        { key: 'a', displayName: 'WizardRod 5-70B', parts: [P('blade', 'WizardRod'), P('ratchet', '5-70'), P('bit', 'Ball')], bladeType: 'stamina', topCuts: 40, wins: 15, firstRate: 0.37, winShare: 0.5, usage: 0.4, tier: 'S', rank: 1 },
        { key: 'b', displayName: 'WizardRod 9-60H', parts: [P('blade', 'WizardRod'), P('ratchet', '9-60'), P('bit', 'Hexa')], bladeType: 'stamina', topCuts: 10, wins: 3, firstRate: 0.3, winShare: 0.1, usage: 0.1, tier: 'A', rank: 2 },
        { key: 'c', displayName: 'SharkEdge 3-60LF', parts: [P('blade', 'SharkEdge'), P('ratchet', '3-60'), P('bit', 'Low Flat')], bladeType: 'attack', topCuts: 5, wins: 1, firstRate: 0.2, winShare: 0.03, usage: 0.05, tier: 'B', rank: 3 },
      ],
      blades: [],
    },
  ],
  tournaments: [],
  failures: [],
};

function setup() {
  const db = memDb();
  importSeed(db, {
    format: 'beyblade-x-vault-catalog',
    version: 1,
    beyblades: [
      { uid: 'bey:hexa-only', name: 'Pack sólo Hexa', parts: { bit: 'bit:hexa' } },
    ],
    products: [
      { uid: 'takara_tomy:BIT', brand: 'takara_tomy', code: 'BIT', name: 'Pack sólo Bit Hexa', productType: 'booster', contents: [{ part: 'bit:hexa' }] },
      { uid: 'takara_tomy:SHARK', brand: 'takara_tomy', code: 'SHARK', name: 'Starter Shark', productType: 'starter', contents: [{ beyblade: 'bey:sharkedge-3-60lf' }] },
      {
        uid: 'takara_tomy:RB',
        brand: 'takara_tomy',
        code: 'RB',
        name: 'Random Booster',
        productType: 'random_booster',
        contents: [
          { beyblade: 'bey:wizardrod-5-70db', variant: '01', random: true },
          { beyblade: 'bey:sharkedge-3-60lf', variant: '02', random: true },
        ],
      },
    ],
  } as any);
  storeMeta(db, META);
  return db;
}

describe('Mejores compras', () => {
  it('calcula la presencia en el meta de cada pieza a partir de las combinaciones del top 3', () => {
    const db = setup();
    const { shares, comboSlots } = partMetaShares(db, '90d');
    expect(comboSlots).toBe(100);
    expect(shares.get(partId(db, 'blade:wizardrod'))!.share).toBe(50);
    expect(shares.get(partId(db, 'ratchet:5-70'))!.share).toBe(40);
    expect(shares.get(partId(db, 'bit:hexa'))!.share).toBe(10);
    expect(shares.get(partId(db, 'blade:sharkedge'))!.share).toBe(5);
  });

  it('un pack con varias piezas del meta vale más que uno que sólo trae un Bit', () => {
    const db = setup();
    const { rows } = bestBuys(db, { period: '90d' });
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));
    // Test Starter = WizardRod (50) + 5-70 (40) + Ball (40) = 130
    expect(byName['Test Starter'].score).toBeCloseTo(130);
    expect(byName['Pack sólo Bit Hexa'].score).toBeCloseTo(10);
    expect(byName['Starter Shark'].score).toBeCloseTo(15);
    expect(rows[0].name).toBe('Test Starter');
    expect(rows[0].grade).toBe('S');
    expect(byName['Test Starter'].metaParts.map((p) => p.name)).toEqual(['WizardRod', '5-70', 'Ball']);
    expect(byName['Pack sólo Bit Hexa'].grade).toBe('D');
  });

  it('Random Booster: usa el valor medio de sus variantes e indica la mejor', () => {
    const db = setup();
    const rb = bestBuys(db, { period: '90d' }).rows.find((r) => r.name === 'Random Booster')!;
    expect(rb.isRandom).toBe(true);
    expect(rb.variants).toHaveLength(2);
    expect(rb.score).toBeCloseTo((130 + 15) / 2);
    expect(rb.bestVariant!.code).toBe('01');
  });

  it('las piezas que ya tienes cuentan menos (opcional) y se pueden ocultar los packs que tienes', () => {
    const db = setup();
    registerPack(db, {
      name: 'Mi Test Starter',
      brandId: 1,
      catalogProductId: db.get<any>(`SELECT id FROM catalog_products WHERE product_code = 'TEST-01'`)!.id,
      beyblades: [{ name: 'W', parts: { blade: partId(db, 'blade:wizardrod'), ratchet: partId(db, 'ratchet:5-70'), bit: partId(db, 'bit:ball') } }],
    });
    const withOwned = bestBuys(db, { period: '90d', considerOwned: true }).rows.find((r) => r.name === 'Test Starter')!;
    expect(withOwned.score).toBeCloseTo(130 * 0.25);
    expect(withOwned.newMetaParts).toBe(0);
    const ignoreOwned = bestBuys(db, { period: '90d', considerOwned: false }).rows.find((r) => r.name === 'Test Starter')!;
    expect(ignoreOwned.score).toBeCloseTo(130);
    expect(bestBuys(db, { period: '90d', hideOwnedPacks: true }).rows.some((r) => r.name === 'Test Starter')).toBe(false);
  });

  it('sin datos competitivos no inventa nada', () => {
    const db = memDb();
    expect(bestBuys(db, { period: '90d' }).rows).toEqual([]);
  });
});

describe('Precio propio y lista de deseos', () => {
  const pid = (db: any, name: string) => db.get(`SELECT id FROM catalog_products WHERE name = ?`, name).id;

  it('calcula el valor por cada 10 € con el precio que anotas y puede ordenar por él', () => {
    const db = setup();
    setProductPrice(db, pid(db, 'Test Starter'), 26, 'EUR'); // 130 puntos / 26 € → 50 por cada 10 €
    setProductPrice(db, pid(db, 'Pack sólo Bit Hexa'), 1, 'EUR'); // 10 puntos / 1 € → 100 por cada 10 €
    const byScore = bestBuys(db, { period: '90d' }).rows;
    expect(byScore[0].name).toBe('Test Starter');
    expect(byScore[0].valuePer10).toBeCloseTo(50);
    const byValue = bestBuys(db, { period: '90d', sort: 'value' }).rows;
    expect(byValue[0].name).toBe('Pack sólo Bit Hexa');
    expect(byValue[0].valuePer10).toBeCloseTo(100);
    expect(byValue.find((r) => r.name === 'Starter Shark')!.valuePer10).toBeNull();
    setProductPrice(db, pid(db, 'Test Starter'), null, 'EUR');
    expect(bestBuys(db, { period: '90d' }).rows[0].myPrice).toBeNull();
  });

  it('la lista de deseos suma cada pieza del meta una sola vez y el coste total', () => {
    const db = setup();
    setWished(db, pid(db, 'Test Starter'), true);
    setWished(db, pid(db, 'Random Booster'), true);
    setProductPrice(db, pid(db, 'Test Starter'), 20, 'EUR');
    setProductPrice(db, pid(db, 'Random Booster'), 15, 'EUR');
    const r = bestBuys(db, { period: '90d' });
    // WizardRod, 5-70 y Ball vienen en los dos: cuentan una vez (50 + 40 + 40) + SharkEdge, 3-60, LF (5 + 5 + 5).
    expect(r.wishlist.score).toBeCloseTo(145);
    expect(r.wishlist.total).toBe(35);
    expect(r.wishlist.currency).toBe('EUR');
    expect(r.wishlist.count).toBe(2);
    expect(bestBuys(db, { period: '90d', onlyWishlist: true }).rows.map((x) => x.name).sort()).toEqual(['Random Booster', 'Test Starter']);
    setWished(db, pid(db, 'Random Booster'), false);
    expect(bestBuys(db, { period: '90d' }).wishlist.count).toBe(1);
  });
});
