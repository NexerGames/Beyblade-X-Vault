import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Disc3, Download, Filter, LayoutGrid, List, Package, PackagePlus, Search, Star, Table2, X } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced, useLocalState } from '../lib/hooks';
import { fmtDate, fmtMoney, productTypeLabel } from '../lib/format';
import { BrandBadge, Empty, FavButton, Loading, Tabs, VaultImg, useErrorHandler, useToast } from '../components/ui';
import { ConfigChips, PartPicker } from '../components/pickers';
import { PACK_STATUS, PACK_STATUS_LABEL, PRODUCT_TYPES, PRODUCT_TYPE_LABEL } from '../../shared/constants';

import { t as tr } from '../i18n';

type View = 'grid' | 'list' | 'table';

export function CollectionPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as 'beyblades' | 'packs') ?? 'beyblades';
  const navigate = useNavigate();
  const [view, setView] = useLocalState<View>('collectionView', 'grid');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 150);
  const [showFilters, setShowFilters] = useState(!!params.get('modificados'));
  const [f, setF] = useState<any>({ modifiedOnly: !!params.get('modificados'), sort: 'date' });
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v || undefined }));
  const { data: series } = useData(() => call('collection.series'), []);
  const { data: tags } = useData(() => call('tags.list'), []);
  const { data: beys, loading } = useData(() => call('collection.beyblades', { ...f, search: dq || undefined }), [JSON.stringify(f), dq]);
  const { data: packs, loading: lp } = useData(() => call('collection.packs', { brandId: f.brandId, productType: f.productType, status: f.packStatus, series: f.series, dateFrom: f.dateFrom, dateTo: f.dateTo, favorite: f.favorite, sort: f.sort, search: dq || undefined }), [JSON.stringify(f), dq]);
  const onError = useErrorHandler();
  const toast = useToast();
  const activeFilters = Object.entries(f).filter(([k, v]) => k !== 'sort' && v).length;

  const exportCsv = async () => {
    const kind = tab === 'packs' ? 'packs' : 'beyblades';
    const file = await call('dialog.save', { defaultPath: `beyblade-x-${kind}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (!file) return;
    try {
      await call('data.exportCsv', kind, file);
      toast('ok', tr("Exportación CSV creada"));
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Mi colección")}</h1>
          <div className="subtitle">
            {beys?.length ?? 0} {tr("Beyblades ·")} {packs?.length ?? 0} {tr("packs")}
          </div>
        </div>
        <div className="actions">
          <button className="btn" onClick={exportCsv}>
            <Download size={15} /> {tr("Exportar CSV")}
          </button>
          <button className="btn primary" onClick={() => navigate('/anadir')}>
            <PackagePlus size={16} /> {tr("Añadir pack")}
          </button>
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={(t) => setParams({ tab: t })}
        items={[
          { key: 'beyblades', label: tr("Beyblades"), count: beys?.length, icon: <Disc3 size={15} /> },
          { key: 'packs', label: tr("Packs"), count: packs?.length, icon: <Package size={15} /> },
        ]}
      />
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 420 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Buscar por nombre, pieza, código…")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className={`btn ${showFilters ? 'active' : ''}`} onClick={() => setShowFilters((s) => !s)}>
          <Filter size={15} /> {tr("Filtros")} {activeFilters ? `(${activeFilters})` : ''}
        </button>
        <select className="input" value={f.sort} onChange={(e) => set('sort', e.target.value)} title={tr("Ordenar")}>
          <option value="date">{tr("Más recientes")}</option>
          <option value="purchase">{tr("Fecha de compra")}</option>
          <option value="name">{tr("Nombre")}</option>
          <option value="brand">{tr("Marca")}</option>
          <option value="type">{tr("Tipo")}</option>
        </select>
        <span className="spacer" />
        <div className="btn-group">
          <button className={`btn icon ${view === 'grid' ? 'active' : ''}`} title={tr("Cuadrícula")} onClick={() => setView('grid')}>
            <LayoutGrid size={15} />
          </button>
          <button className={`btn icon ${view === 'list' ? 'active' : ''}`} title={tr("Lista")} onClick={() => setView('list')}>
            <List size={15} />
          </button>
          <button className={`btn icon ${view === 'table' ? 'active' : ''}`} title={tr("Tabla")} onClick={() => setView('table')}>
            <Table2 size={15} />
          </button>
        </div>
      </div>
      {showFilters && (
        <div className="filters">
          <select className="input" value={f.brandId ?? ''} onChange={(e) => set('brandId', Number(e.target.value))}>
            <option value="">{tr("Todas las marcas")}</option>
            <option value="1">{tr("Takara Tomy")}</option>
            <option value="2">{tr("Hasbro")}</option>
            <option value="3">{tr("Otra")}</option>
          </select>
          <select className="input" value={f.series ?? ''} onChange={(e) => set('series', e.target.value)}>
            <option value="">{tr("Todas las series")}</option>
            {(series ?? []).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select className="input" value={f.productType ?? ''} onChange={(e) => set('productType', e.target.value)}>
            <option value="">{tr("Todos los tipos de pack")}</option>
            {PRODUCT_TYPES.map((t) => (
              <option key={t} value={t}>
                {tr(PRODUCT_TYPE_LABEL[t])}
              </option>
            ))}
          </select>
          <select className="input" value={f.packStatus ?? ''} onChange={(e) => set('packStatus', e.target.value)}>
            <option value="">{tr("Cualquier estado")}</option>
            {PACK_STATUS.map((s) => (
              <option key={s} value={s}>
                {tr(PACK_STATUS_LABEL[s])}
              </option>
            ))}
          </select>
          {tab === 'beyblades' && (
            <>
              <div style={{ width: 200 }}>
                <PartPicker kind="blade" value={f.bladePartId} onChange={(id) => set('bladePartId', id)} placeholder={tr("Blade…")} allowCreate={false} />
              </div>
              <div style={{ width: 160 }}>
                <PartPicker kind="ratchet" value={f.ratchetPartId} onChange={(id) => set('ratchetPartId', id)} placeholder={tr("Ratchet…")} allowCreate={false} />
              </div>
              <div style={{ width: 160 }}>
                <PartPicker kind="bit" value={f.bitPartId} onChange={(id) => set('bitPartId', id)} placeholder={tr("Bit…")} allowCreate={false} />
              </div>
            </>
          )}
          <input type="date" className="input" value={f.dateFrom ?? ''} onChange={(e) => set('dateFrom', e.target.value)} title={tr("Adquirido desde")} />
          <input type="date" className="input" value={f.dateTo ?? ''} onChange={(e) => set('dateTo', e.target.value)} title={tr("Adquirido hasta")} />
          {tab === 'beyblades' && (tags?.length ?? 0) > 0 && (
            <select className="input" value={f.tagId ?? ''} onChange={(e) => set('tagId', Number(e.target.value))}>
              <option value="">{tr("Cualquier etiqueta")}</option>
              {tags!.map((t: any) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
          <label className="check">
            <input type="checkbox" checked={!!f.favorite} onChange={(e) => set('favorite', e.target.checked)} /> {tr("Favoritos")}
          </label>
          {tab === 'beyblades' && (
            <label className="check">
              <input type="checkbox" checked={!!f.modifiedOnly} onChange={(e) => set('modifiedOnly', e.target.checked)} /> {tr("Sólo modificados respecto a fábrica")}
            </label>
          )}
          {activeFilters > 0 && (
            <button className="btn sm ghost" onClick={() => setF({ sort: f.sort })}>
              <X size={14} /> {tr("Limpiar")}
            </button>
          )}
        </div>
      )}

      {tab === 'beyblades' ? (
        loading && !beys ? (
          <Loading />
        ) : !beys?.length ? (
          <Empty icon={<Disc3 size={24} />} title={activeFilters || dq ? tr("Ningún Beyblade coincide") : tr("Aún no hay Beyblades")} action={!activeFilters && !dq && <button className="btn primary" onClick={() => navigate('/anadir')}>{tr("Añadir pack")}</button>}>
            {activeFilters || dq ? tr("Prueba a quitar filtros.") : tr("Registra un pack para empezar.")}
          </Empty>
        ) : view === 'grid' ? (
          <div className="bey-grid">
            {beys.map((b) => (
              <div key={b.id} className="bey-card" onClick={() => navigate(`/coleccion/beyblade/${b.id}`)}>
                <div className="media">
                  <VaultImg imageId={b.imageId} url={b.imageUrl} thumb alt={b.name} />
                  <div className="corner">
                    <BrandBadge brandId={b.brandId} />
                    {!b.isOriginal && b.hasOriginal && <span className="badge warn">{tr("Modificado")}</span>}
                  </div>
                  <div className="fav">
                    <FavButton value={b.favorite} onChange={(v) => call('collection.updateBeyblade', b.id, { favorite: v }).catch(onError)} />
                  </div>
                </div>
                <div className="body">
                  <div className="title ellipsis">{b.name}</div>
                  <ConfigChips parts={b.current} changed={b.changedSlots} />
                  <div className="small muted ellipsis">{b.packName}</div>
                </div>
              </div>
            ))}
          </div>
        ) : view === 'list' ? (
          <div className="card">
            <div className="list" style={{ padding: 6 }}>
              {beys.map((b) => (
                <div key={b.id} className="list-item clickable" onClick={() => navigate(`/coleccion/beyblade/${b.id}`)}>
                  <div className="thumb lg">
                    <VaultImg imageId={b.imageId} url={b.imageUrl} thumb />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="row" style={{ gap: 8 }}>
                      <b>{b.name}</b>
                      {b.favorite && <Star size={13} fill="var(--warn)" color="var(--warn)" />}
                      {!b.isOriginal && b.hasOriginal && <span className="badge warn">{tr("Modificado")}</span>}
                    </div>
                    <div style={{ marginTop: 4 }}>
                      <ConfigChips parts={b.current} changed={b.changedSlots} />
                    </div>
                  </div>
                  <div className="small muted" style={{ textAlign: 'right' }}>
                    <div>{b.packName}</div>
                    <div>{fmtDate(b.purchaseDate)}</div>
                  </div>
                  <BrandBadge brandId={b.brandId} />
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th></th>
                  <th>{tr("Nombre")}</th>
                  <th>{tr("Marca")}</th>
                  <th>{tr("Montaje actual")}</th>
                  <th>{tr("Estado")}</th>
                  <th>{tr("Pack")}</th>
                  <th>{tr("Código")}</th>
                  <th>{tr("Compra")}</th>
                </tr>
              </thead>
              <tbody>
                {beys.map((b) => (
                  <tr key={b.id} className="clickable" onClick={() => navigate(`/coleccion/beyblade/${b.id}`)}>
                    <td style={{ width: 52 }}>
                      <div className="thumb" style={{ width: 36, height: 36 }}>
                        <VaultImg imageId={b.imageId} url={b.imageUrl} thumb />
                      </div>
                    </td>
                    <td>
                      <b>{b.name}</b> {b.favorite && <Star size={12} fill="var(--warn)" color="var(--warn)" />}
                    </td>
                    <td>
                      <BrandBadge brandId={b.brandId} />
                    </td>
                    <td>{b.currentText}</td>
                    <td>{b.isOriginal ? <span className="badge ok">{tr("Original")}</span> : b.hasOriginal ? <span className="badge warn">{tr("Modificado")}</span> : '—'}</td>
                    <td className="muted">{b.packName}</td>
                    <td className="mono">{b.productCode ?? '—'}</td>
                    <td>{fmtDate(b.purchaseDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : lp && !packs ? (
        <Loading />
      ) : !packs?.length ? (
        <Empty icon={<Package size={24} />} title={tr("No hay packs")} action={<button className="btn primary" onClick={() => navigate('/anadir')}>{tr("Añadir pack")}</button>} />
      ) : view === 'grid' ? (
        <div className="bey-grid">
          {packs.map((p) => (
            <div key={p.id} className="bey-card" onClick={() => navigate(`/coleccion/pack/${p.id}`)}>
              <div className="media">
                <VaultImg imageId={p.imageId} url={p.imageUrl} thumb alt={p.name} icon={<Package size={40} />} />
                <div className="corner">
                  <BrandBadge brandId={p.brandId} />
                  {p.status !== 'in_collection' && <span className="badge">{tr(PACK_STATUS_LABEL[p.status as keyof typeof PACK_STATUS_LABEL])}</span>}
                </div>
                <div className="fav">
                  <FavButton value={p.favorite} onChange={(v) => call('collection.updatePack', p.id, { favorite: v }).catch(onError)} />
                </div>
              </div>
              <div className="body">
                <div className="title ellipsis">{p.name}</div>
                <div className="small muted">
                  {productTypeLabel(p.productType)}
                  {p.productCode ? ` · ${p.productCode}` : ''}
                </div>
                <div className="small">
                  {p.beybladeCount} {tr("Beyblade(s) ·")} {p.pieceCount} {tr("piezas")}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th></th>
                <th>{tr("Pack")}</th>
                <th>{tr("Marca")}</th>
                <th>{tr("Tipo")}</th>
                <th>{tr("Código")}</th>
                <th>{tr("Compra")}</th>
                <th>{tr("Precio")}</th>
                <th>{tr("Tienda")}</th>
                <th>{tr("Estado")}</th>
                <th>{tr("Contenido")}</th>
              </tr>
            </thead>
            <tbody>
              {packs.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => navigate(`/coleccion/pack/${p.id}`)}>
                  <td style={{ width: 52 }}>
                    <div className="thumb" style={{ width: 36, height: 36 }}>
                      <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<Package size={16} />} />
                    </div>
                  </td>
                  <td>
                    <b>{p.name}</b>
                  </td>
                  <td>
                    <BrandBadge brandId={p.brandId} />
                  </td>
                  <td>{productTypeLabel(p.productType)}</td>
                  <td className="mono">{p.productCode ?? '—'}</td>
                  <td>{fmtDate(p.purchaseDate)}</td>
                  <td>{fmtMoney(p.priceCents, p.currency)}</td>
                  <td>{p.store ?? '—'}</td>
                  <td>{tr(PACK_STATUS_LABEL[p.status as keyof typeof PACK_STATUS_LABEL])}</td>
                  <td className="muted">
                    {p.beybladeCount} {tr("Bey ·")} {p.pieceCount} {tr("piezas")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
