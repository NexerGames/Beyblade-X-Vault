import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, Dice5, Heart, Info, PackagePlus, Search, ShoppingCart } from 'lucide-react';
import { call } from '../lib/api';
import { useErrorHandler } from '../components/ui';
import { useData, useDebounced, useLocalState } from '../lib/hooks';
import { fmtDate, fmtMoney, fmtRelative, productTypeLabel } from '../lib/format';
import { BrandBadge, Empty, Loading, VaultImg } from '../components/ui';
import { PRODUCT_TYPES, PRODUCT_TYPE_LABEL } from '../../shared/constants';
import { t as tr } from '../i18n';

type Period = '30d' | '90d' | 'all';
type Result = Awaited<ReturnType<typeof call<'meta.bestBuys'>>>;
type Row = Result['rows'][number];
type Part = Row['parts'][number];

const grades = (): { g: Row['grade']; label: string; desc: string }[] => [
  { g: 'S', label: tr("Compra prioritaria"), desc: tr("Trae varias de las piezas más usadas en torneos ahora mismo.") },
  { g: 'A', label: tr("Muy recomendable"), desc: tr("Aporta piezas importantes del meta.") },
  { g: 'B', label: tr("Interesante"), desc: tr("Tiene alguna pieza útil para competir.") },
  { g: 'C', label: tr("Opcional"), desc: tr("Aporta poco al meta actual.") },
  { g: 'D', label: tr("Poco útil para competir"), desc: tr("Sus piezas casi no aparecen en torneos. Puede merecer la pena por coleccionismo.") },
];

function PartChip({ p }: { p: Part }) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className={`buy-part ${p.owned ? 'owned' : ''}`}
      onClick={(e) => (e.stopPropagation(), navigate(`/catalogo/pieza/${p.partId}`))}
      title={`${p.bestCombos.length ? tr('Se usa en: {0}', p.bestCombos.join(', ')) : ''}${p.owned ? ' · ' + tr('Ya tienes {0}', p.owned) : ''}`}
    >
      <span className="chip-img">
        <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<span />} />
      </span>
      <span className="buy-part-name">{p.name}</span>
      <span className="buy-part-share">{p.share.toFixed(1).replace('.', ',')}%</span>
      {p.owned > 0 && <CheckCircle2 size={12} className="buy-owned-icon" />}
    </button>
  );
}

const myCurrency = () => localStorage.getItem('bxv:currency') || 'EUR';
const money = (amount: number, currency: string) => fmtMoney(Math.round(amount * 100), currency);

/** Campo para anotar el precio que has visto en tu tienda (se guarda al salir del campo o con Intro). */
function PriceInput({ r, onSaved }: { r: Row; onSaved: () => void }) {
  const onError = useErrorHandler();
  const [v, setV] = useState(r.myPrice != null ? String(r.myPrice).replace('.', ',') : '');
  const save = async () => {
    const txt = v.trim().replace(',', '.');
    const amount = txt === '' ? null : Number(txt);
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) return setV(r.myPrice != null ? String(r.myPrice) : '');
    if (amount === r.myPrice) return;
    try {
      await call('buys.setPrice', r.productId, amount, r.myCurrency ?? myCurrency());
      onSaved();
    } catch (e) {
      onError(e);
    }
  };
  return (
    <label className="buy-price" onClick={(e) => e.stopPropagation()} title={tr('El precio que has visto en tu tienda. Sólo se guarda en tu equipo.')}>
      <span className="small muted">{tr('Tu precio')}</span>
      <input
        className="input"
        inputMode="decimal"
        placeholder="—"
        value={v}
        onChange={(e) => setV(e.target.value.replace(/[^0-9.,]/g, ''))}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <span className="small muted">{r.myCurrency ?? myCurrency()}</span>
    </label>
  );
}

function BuyCard({ r, top, onChanged }: { r: Row; top: number; onChanged: () => void }) {
  const navigate = useNavigate();
  const onError = useErrorHandler();
  const [open, setOpen] = useState(false);
  const toggleWish = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await call('buys.setWished', r.productId, !r.wished);
      onChanged();
    } catch (err) {
      onError(err);
    }
  };
  const others = r.parts.filter((p) => !p.isMeta);
  return (
    <div className="buy-card" onClick={() => navigate(`/catalogo/producto/${r.productId}`)}>
      <div className="thumb lg buy-thumb">
        <VaultImg imageId={r.imageId} url={r.imageUrl} thumb />
      </div>
      <div className="buy-body">
        <div className="row nowrap" style={{ gap: 8 }}>
          <button className={`wish-btn ${r.wished ? 'on' : ''}`} onClick={toggleWish} title={r.wished ? tr('Quitar de la lista de deseos') : tr('Añadir a la lista de deseos')} aria-pressed={r.wished}>
            <Heart size={15} />
          </button>
          <b className="buy-name ellipsis">{r.name}</b>
          <BrandBadge brandId={r.brandId} />
          {r.ownedPacks > 0 && <span className="badge accent">{tr('Ya lo tienes')}</span>}
        </div>
        <div className="small muted">
          {r.code ? <span className="mono">{r.code}</span> : null}
          {r.code ? ' · ' : ''}
          {productTypeLabel(r.productType)}
          {r.priceText ? ` · ${r.priceText}` : ''}
          {r.releaseDate ? ` · ${fmtDate(r.releaseDate)}` : ''}
        </div>
        <div className="row" style={{ gap: 6, marginTop: 4 }}>
          {r.metaParts.length ? r.metaParts.map((p) => <PartChip key={p.partId} p={p} />) : <span className="small muted">{tr('Ninguna pieza con presencia relevante en el meta')}</span>}
        </div>
        {others.length > 0 && (
          <div className="small muted">
            {tr('Otras piezas:')} {others.map((p) => p.name).join(', ')}
          </div>
        )}
        {r.isRandom && r.bestVariant && (
          <div className="small">
            <button className="link-btn" onClick={(e) => (e.stopPropagation(), setOpen(!open))}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              <Dice5 size={13} /> {tr('Producto aleatorio: valor medio de {0} variantes. Mejor caso: {1}', r.variants.length, r.bestVariant.name)}
            </button>
            {open && (
              <div className="buy-variants">
                {r.variants.map((v) => (
                  <div key={v.code ?? v.name} className="row nowrap" style={{ gap: 8 }}>
                    <span className="badge accent">{v.code}</span>
                    <span className="ellipsis" style={{ flex: 1 }}>
                      {v.name}
                    </span>
                    <span className="mono small">{v.score.toFixed(1)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      <div className="buy-side">
        <div className="buy-score" title={tr('Suma de la presencia en el meta de sus piezas')}>
          {r.score.toFixed(1).replace('.', ',')}
        </div>
        <div className="mini-bar" style={{ width: 90 }}>
          <div style={{ width: `${top ? Math.max(3, (r.score / top) * 100) : 0}%` }} />
        </div>
        <PriceInput key={r.myPrice ?? 'none'} r={r} onSaved={onChanged} />
        {r.valuePer10 != null && (
          <div className="small buy-value" title={tr('Puntos de meta por cada 10 {0} gastados', r.myCurrency ?? '')}>
            {tr('{0} pts / 10 {1}', r.valuePer10.toFixed(1).replace('.', ','), r.myCurrency ?? '')}
          </div>
        )}
        {r.newMetaParts > 0 && <div className="small" style={{ color: 'var(--ok)' }}>{tr('{0} pieza(s) del meta que no tienes', r.newMetaParts)}</div>}
        {r.ownedPacks === 0 && (
          <button className="btn sm" onClick={(e) => (e.stopPropagation(), navigate(`/anadir?producto=${r.productId}`))} title={tr('Registrar este pack en tu colección')}>
            <PackagePlus size={13} /> {tr('Lo he comprado')}
          </button>
        )}
      </div>
    </div>
  );
}

export function BestBuysPage() {
  const [period, setPeriod] = useLocalState<Period>('buysPeriod', '90d');
  const [considerOwned, setConsiderOwned] = useLocalState('buysOwned', true);
  const [hideOwned, setHideOwned] = useLocalState('buysHideOwned', false);
  const [brand, setBrand] = useLocalState<number | ''>('buysBrand', '');
  const [ptype, setPtype] = useState('');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 200);
  const [showD, setShowD] = useState(false);
  const [help, setHelp] = useState(false);
  const [sort, setSort] = useLocalState<'score' | 'value'>('buysSort', 'score');
  const [onlyWish, setOnlyWish] = useLocalState('buysOnlyWish', false);
  const { data: status } = useData(() => call('meta.status'), []);
  const { data, loading, reload } = useData(
    () =>
      call('meta.bestBuys', { period, considerOwned, hideOwnedPacks: hideOwned, brandId: brand || undefined, productType: ptype || undefined, search: dq || undefined, sort, onlyWishlist: onlyWish }),
    [period, considerOwned, hideOwned, brand, ptype, dq, sort, onlyWish],
  );
  const rows = data?.rows ?? [];
  const top = Math.max(0, ...rows.map((r) => r.score));
  const wl = data?.wishlist;
  const priced = rows.filter((r) => r.valuePer10 != null);
  const unpriced = rows.filter((r) => r.valuePer10 == null);
  const scope = status?.periods.find((p) => p.period === period)?.scope;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr('Mejores compras')}</h1>
          <div className="subtitle">{tr('Qué packs merecen más la pena según el meta de torneos y las piezas que traen')}</div>
        </div>
        <div className="actions">
          <div className="btn-group">
            {(['30d', '90d', 'all'] as Period[]).map((p) => (
              <button key={p} className={`btn ${period === p ? 'active' : ''}`} onClick={() => setPeriod(p)}>
                {p === '30d' ? tr('Últimos 30 días') : p === '90d' ? tr('Últimos 90 días') : tr('Histórico')}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="meta-strip">
        <ShoppingCart size={18} />
        <div style={{ flex: 1 }}>
          {tr('Cada pack suma la presencia en el meta de sus piezas: el % de combinaciones del top 3 de los torneos que usan cada pieza.')}{' '}
          {scope ? tr('Datos: {0} torneos WBO ({1}).', scope.tournaments?.toLocaleString(document.documentElement.lang), status?.lastUpdate ? fmtRelative(status.lastUpdate) : '') : ''}
          <div className="small muted">{tr('Es un cálculo de la app a partir de datos públicos, no una recomendación oficial. Pulsa una pieza para ver dónde se usa.')}</div>
        </div>
        <button className="btn ghost sm" onClick={() => setHelp(!help)}>
          <Info size={14} /> {tr('Cómo se calcula')}
        </button>
      </div>
      {help && (
        <div className="panel" style={{ marginBottom: 16 }}>
          <div className="stack small">
            <div>
              <b>1.</b> {tr('Presencia de una pieza = top cuts de todas las combinaciones que la usan ÷ total de combinaciones en el top 3 del periodo.')}
            </div>
            <div>
              <b>2.</b> {tr('Valor del pack = suma de la presencia de sus piezas distintas (una copia repetida suma un 30 % más).')}
            </div>
            <div>
              <b>3.</b> {tr('Si tienes activado «Tener en cuenta lo que ya tengo», las piezas que ya posees cuentan sólo un 25 %.')}
            </div>
            <div>
              <b>4.</b> {tr('Random Boosters: valor medio de todas sus variantes (no sabes cuál te tocará).')}
            </div>
            <div>
              <b>5.</b> {tr('El nivel (S, A, B, C, D) es relativo al mejor pack de la lista: S ≥ 70 %, A ≥ 45 %, B ≥ 25 %, C ≥ 10 %.')}
            </div>
            <div>
              <b>6.</b> {tr('Valor por precio: si anotas el precio que ves en tu tienda, se calcula cuántos puntos de meta consigues por cada 10 de tu moneda. Los precios sólo se guardan en tu equipo.')}
            </div>
          </div>
        </div>
      )}

      <div className="toolbar" style={{ flexWrap: 'wrap' }}>
        <div className="input-icon" style={{ flex: 1, minWidth: 220, maxWidth: 300 }}>
          <Search size={15} />
          <input className="input" placeholder={tr('Buscar pack o código…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={brand} onChange={(e) => setBrand(e.target.value ? Number(e.target.value) : '')}>
          <option value="">{tr('Ambas marcas')}</option>
          <option value="1">Takara Tomy</option>
          <option value="2">Hasbro</option>
        </select>
        <select className="input" value={ptype} onChange={(e) => setPtype(e.target.value)}>
          <option value="">{tr('Todos los tipos')}</option>
          {PRODUCT_TYPES.map((t) => (
            <option key={t} value={t}>
              {tr(PRODUCT_TYPE_LABEL[t])}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={considerOwned} onChange={(e) => setConsiderOwned(e.target.checked)} /> {tr('Tener en cuenta lo que ya tengo')}
        </label>
        <label className="check">
          <input type="checkbox" checked={hideOwned} onChange={(e) => setHideOwned(e.target.checked)} /> {tr('Ocultar los packs que ya tengo')}
        </label>
        <label className="check">
          <input type="checkbox" checked={onlyWish} onChange={(e) => setOnlyWish(e.target.checked)} /> {tr('Sólo mi lista de deseos')}
        </label>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value as 'score' | 'value')}>
          <option value="score">{tr('Ordenar por puntuación (niveles)')}</option>
          <option value="value">{tr('Ordenar por valor por precio')}</option>
        </select>
      </div>

      {wl && wl.count > 0 && (
        <div className="panel wish-panel">
          <div className="row" style={{ gap: 10, alignItems: 'center' }}>
            <Heart size={18} className="wish-icon" />
            <div style={{ flex: 1 }}>
              <b>{tr('Tu lista de deseos: {0} producto(s)', wl.count)}</b>
              <div className="small muted">
                {tr('Comprándolo todo conseguirías {0} pieza(s) del meta que no tienes (cada pieza cuenta una vez aunque venga en varios packs) · {1} puntos de meta.', wl.newMetaParts.length, wl.score.toFixed(1).replace('.', ','))}
                {wl.total != null && wl.currency ? ' ' + tr('Coste según tus precios: {0} ({1} de {2} con precio).', money(wl.total, wl.currency), wl.pricedCount, wl.shown) : ''}
              </div>
            </div>
            {!onlyWish && (
              <button className="btn sm" onClick={() => setOnlyWish(true)}>
                {tr('Ver sólo la lista')}
              </button>
            )}
          </div>
          {wl.newMetaParts.length > 0 && (
            <div className="row" style={{ gap: 6, marginTop: 8 }}>
              {wl.newMetaParts.map((p) => (
                <PartChip key={p.partId} p={p} />
              ))}
            </div>
          )}
        </div>
      )}

      {loading && !data ? (
        <Loading />
      ) : !rows.length ? (
        <Empty icon={<ShoppingCart size={24} />} title={tr('No hay datos para calcular')}>
          {tr('Actualiza los datos competitivos o quita filtros.')}
        </Empty>
      ) : sort === 'value' ? (
        <>
          {!priced.length && (
            <div className="panel small muted" style={{ marginBottom: 12 }}>
              {tr('Escribe en «Tu precio» lo que cuesta cada pack en tu tienda para ordenarlos por valor por precio.')}
            </div>
          )}
          <div className="stack" style={{ gap: 8 }}>
            {priced.map((r) => (
              <BuyCard key={r.productId} r={r} top={top} onChanged={reload} />
            ))}
          </div>
          {unpriced.length > 0 && (
            <>
              <div className="buy-group-head" style={{ marginTop: 18 }}>
                <span className="tier tier-none">—</span>
                <div style={{ flex: 1 }}>
                  <b>{tr('Sin precio anotado')}</b> <span className="muted small">({unpriced.length})</span>
                </div>
                <button className="btn sm" onClick={() => setShowD(!showD)}>
                  {showD ? tr('Ocultar') : tr('Mostrar')}
                </button>
              </div>
              {showD && (
                <div className="stack" style={{ gap: 8 }}>
                  {unpriced.map((r) => (
                    <BuyCard key={r.productId} r={r} top={top} onChanged={reload} />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        grades().map(({ g, label, desc }) => {
          const items = rows.filter((r) => r.grade === g);
          if (!items.length) return null;
          const collapsed = g === 'D' && !showD;
          return (
            <div key={g} className="buy-group">
              <div className="buy-group-head" onClick={() => g === 'D' && setShowD(!showD)} style={{ cursor: g === 'D' ? 'pointer' : 'default' }}>
                <span className={`tier tier-${g.toLowerCase()}`}>{g}</span>
                <div style={{ flex: 1 }}>
                  <b>{label}</b> <span className="muted small">({items.length})</span>
                  <div className="small muted">{desc}</div>
                </div>
                {g === 'D' && <span className="small muted">{collapsed ? tr('Mostrar') : tr('Ocultar')}</span>}
              </div>
              {!collapsed && (
                <div className="stack" style={{ gap: 8 }}>
                  {items.map((r) => (
                    <BuyCard key={r.productId} r={r} top={top} onChanged={reload} />
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
