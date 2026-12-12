import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ChevronRight, Dice5, Info, PackagePlus, Search, ShoppingCart } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced, useLocalState } from '../lib/hooks';
import { fmtDate, fmtRelative, productTypeLabel } from '../lib/format';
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

function BuyCard({ r, top }: { r: Row; top: number }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const others = r.parts.filter((p) => !p.isMeta);
  return (
    <div className="buy-card" onClick={() => navigate(`/catalogo/producto/${r.productId}`)}>
      <div className="thumb lg buy-thumb">
        <VaultImg imageId={r.imageId} url={r.imageUrl} thumb />
      </div>
      <div className="buy-body">
        <div className="row nowrap" style={{ gap: 8 }}>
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
  const { data: status } = useData(() => call('meta.status'), []);
  const { data, loading } = useData(
    () => call('meta.bestBuys', { period, considerOwned, hideOwnedPacks: hideOwned, brandId: brand || undefined, productType: ptype || undefined, search: dq || undefined }),
    [period, considerOwned, hideOwned, brand, ptype, dq],
  );
  const rows = data?.rows ?? [];
  const top = rows[0]?.score ?? 0;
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
            <div className="muted">{tr('No tiene en cuenta el precio ni la disponibilidad en tiendas, que varían según el país.')}</div>
          </div>
        </div>
      )}

      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 300 }}>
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
      </div>

      {loading && !data ? (
        <Loading />
      ) : !rows.length ? (
        <Empty icon={<ShoppingCart size={24} />} title={tr('No hay datos para calcular')}>
          {tr('Actualiza los datos competitivos o quita filtros.')}
        </Empty>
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
                    <BuyCard key={r.productId} r={r} top={top} />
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
