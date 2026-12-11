import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { kindLabel, productTypeLabel } from '../lib/format';
import { BrandBadge, Empty, Loading, StateBadge, VaultImg } from '../components/ui';

import { t as tr } from '../i18n';

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') ?? '');
  const dq = useDebounced(q, 200);
  const navigate = useNavigate();
  const { data, loading } = useData(() => (dq.trim() ? call('app.search', dq) : Promise.resolve(null)), [dq]);
  const total = data ? data.parts.length + data.pieces.length + data.beyblades.length + data.packs.length + data.builds.length + data.products.length : 0;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Búsqueda")}</h1>
          <div className="subtitle">{tr("Funciona sin Internet sobre tu colección y el catálogo local")}</div>
        </div>
      </div>
      <div className="input-icon" style={{ maxWidth: 640, marginBottom: 20 }}>
        <Search size={16} />
        <input className="input" style={{ height: 42, fontSize: 16 }} autoFocus value={q} onChange={(e) => (setQ(e.target.value), setParams({ q: e.target.value }))} placeholder={tr("Hexa, 9-60, Wizard Rod, Ball, WR-001…")} />
      </div>
      {!dq.trim() ? (
        <Empty icon={<Search size={24} />} title={tr("Escribe algo para buscar")} />
      ) : loading && !data ? (
        <Loading />
      ) : !total ? (
        <Empty title={tr("Sin resultados para “{0}”", dq)} />
      ) : (
        <div className="grid cols-2">
          {data!.pieces.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>{tr("Mis unidades físicas (")}{data!.pieces.length})</h3>
              </div>
              <div className="list">
                {data!.pieces.map((p) => (
                  <div key={p.id} className="list-item clickable" onClick={() => navigate(`/inventario/pieza/${p.id}`)}>
                    <span className="mono" style={{ width: 100 }}>
                      {p.code}
                    </span>
                    <div style={{ flex: 1 }}>
                      <b>{p.partName}</b> <span className="small muted">{kindLabel(p.kind)}</span>
                      <div className="small muted">{p.mountedBeybladeName ? tr("Montada en {0}", p.mountedBeybladeName) : p.originPackName ? tr("De {0}", p.originPackName) : ''}</div>
                    </div>
                    <StateBadge state={p.state} />
                  </div>
                ))}
              </div>
            </div>
          )}
          {data!.parts.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>{tr("Piezas del catálogo (")}{data!.parts.length})</h3>
              </div>
              <div className="list">
                {data!.parts.map((p) => (
                  <div key={p.id} className="list-item clickable" onClick={() => navigate(`/catalogo/pieza/${p.id}`)}>
                    <div className="thumb">
                      <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<span />} />
                    </div>
                    <div style={{ flex: 1 }}>
                      <b>{p.name}</b> {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
                      <div className="small muted">{kindLabel(p.kind)}</div>
                    </div>
                    <span className="small muted">{p.ownedCount ? tr("Tienes {0}", p.ownedCount) : tr("No la tienes")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data!.beyblades.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>{tr("Mis Beyblades (")}{data!.beyblades.length})</h3>
              </div>
              <div className="list">
                {data!.beyblades.map((b) => (
                  <div key={b.id} className="list-item clickable" onClick={() => navigate(`/coleccion/beyblade/${b.id}`)}>
                    <div className="thumb">
                      <VaultImg imageId={b.imageId} url={b.imageUrl} thumb />
                    </div>
                    <div style={{ flex: 1 }}>
                      <b>{b.name}</b>
                      <div className="small muted">{b.currentText}</div>
                    </div>
                    <BrandBadge brandId={b.brandId} />
                  </div>
                ))}
              </div>
            </div>
          )}
          {data!.builds.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>{tr("Builds (")}{data!.builds.length})</h3>
              </div>
              <div className="list">
                {data!.builds.map((b) => (
                  <div key={b.id} className="list-item clickable" onClick={() => navigate(`/builds/${b.id}`)}>
                    <b style={{ flex: 1 }}>{b.name}</b>
                    <span className="small muted">{b.configText}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data!.packs.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>{tr("Mis packs (")}{data!.packs.length})</h3>
              </div>
              <div className="list">
                {data!.packs.map((p) => (
                  <div key={p.id} className="list-item clickable" onClick={() => navigate(`/coleccion/pack/${p.id}`)}>
                    <b style={{ flex: 1 }}>{p.name}</b>
                    <span className="mono small muted">{p.productCode}</span>
                    <BrandBadge brandId={p.brandId} />
                  </div>
                ))}
              </div>
            </div>
          )}
          {data!.products.length > 0 && (
            <div className="panel">
              <div className="panel-head">
                <h3>{tr("Packs del catálogo que lo incluyen (")}{data!.products.length})</h3>
              </div>
              <div className="list">
                {data!.products.map((p) => (
                  <div key={p.id} className="list-item clickable" onClick={() => navigate(`/catalogo/producto/${p.id}`)}>
                    <div className="thumb">
                      <VaultImg imageId={p.imageId} url={p.imageUrl} thumb />
                    </div>
                    <div style={{ flex: 1 }}>
                      <b>{p.name}</b>
                      <div className="small muted">
                        <span className="mono">{p.productCode}</span> · {productTypeLabel(p.productType)}
                      </div>
                    </div>
                    <BrandBadge brandId={p.brandId} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
