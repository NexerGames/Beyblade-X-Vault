import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Boxes, Cog, Disc3, FlaskConical, Heart, Info, Layers, Package, PackagePlus, PlusCircle, RefreshCw, RotateCcw, Search, Star, Wrench } from 'lucide-react';
import { call } from '../lib/api';
import { useData } from '../lib/hooks';
import { fmtRelative } from '../lib/format';
import { BrandBadge, Empty, Loading, VaultImg } from '../components/ui';
import { HISTORY_ACTION_LABEL } from '../../shared/constants';

import { t as tr } from '../i18n';

export function Dashboard() {
  const navigate = useNavigate();
  const { data, loading } = useData(() => call('app.dashboard'), []);
  if (loading && !data) return <div className="page"><Loading /></div>;
  if (!data) return null;
  const c = data.counts;
  const stats = [
    { label: tr("Packs registrados"), value: c.packs, icon: Package, to: '/coleccion?tab=packs', color: '#00d4ff' },
    { label: tr("Beyblades"), value: c.beyblades, icon: Disc3, to: '/coleccion', color: '#ff2e63' },
    { label: tr("Blades"), value: c.blades, icon: Layers, to: '/inventario?f=blade', color: '#7c4dff' },
    { label: tr("Ratchets"), value: c.ratchets, icon: Cog, to: '/inventario?f=ratchet', color: '#ffc53d' },
    { label: tr("Bits"), value: c.bits, icon: Wrench, to: '/inventario?f=bit', color: '#2bffa4' },
    { label: tr("Piezas libres"), value: c.free, icon: Boxes, to: '/inventario?state=free', foot: tr("{0} reservadas por builds", c.reserved), color: '#4da3ff' },
    { label: tr("Piezas montadas"), value: c.mounted, icon: Disc3, to: '/inventario?state=mounted', color: '#ff7a45' },
    { label: tr("Builds guardadas"), value: c.builds, icon: FlaskConical, to: '/builds', foot: tr("{0} favoritas · {1} activas", c.favoriteBuilds, c.activeBuilds), color: '#e040fb' },
  ];
  const quick = [
    { t: tr("Añadir un pack"), d: tr("Desde el catálogo o manual"), i: PackagePlus, to: '/anadir' },
    { t: tr("Añadir un Beyblade"), d: tr("Beyblade individual"), i: PlusCircle, to: '/anadir?tipo=single' },
    { t: tr("Crear una build"), d: tr("Build Lab"), i: FlaskConical, to: '/builds?nueva=1' },
    { t: tr("Consultar inventario"), d: tr("Unidades físicas"), i: Search, to: '/inventario' },
    { t: tr("Actualizar catálogo"), d: tr("Buscar packs nuevos"), i: RefreshCw, to: '/actualizaciones' },
    { t: tr("Restaurar montaje"), d: tr("Volver a fábrica"), i: RotateCcw, to: '/coleccion?modificados=1' },
  ];
  return (
    <div className="page">
      <div className="hero">
        <div className="hero-text">
          <div className="hero-kicker">{tr("Tu colección · Let it rip!")}</div>
          <div className="hero-title">
            {tr("Beyblade")} <span className="x">{tr("X")}</span> {tr("Vault")}
          </div>
          <div className="hero-sub">{tr("Cada pieza física, cada montaje de fábrica y cada build competitiva, bajo control.")}</div>
          <div className="hero-pills">
            <span className="hero-pill">
              <b>{c.beyblades}</b> {tr("Beyblades")}
            </span>
            <span className="hero-pill">
              <b>{c.pieces}</b> {tr("piezas")}
            </span>
            <span className="hero-pill">
              <b>{c.builds}</b> {tr("builds")}
            </span>
            <span className="hero-pill">
              <b>{data.catalog.products}</b> {tr("productos en el catálogo")}
            </span>
          </div>
        </div>
        <div className="hero-spin" aria-hidden>
          <svg viewBox="0 0 200 200">
            <defs>
              <linearGradient id="hg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#00d4ff" />
                <stop offset="0.55" stopColor="#7c4dff" />
                <stop offset="1" stopColor="#ff2e63" />
              </linearGradient>
            </defs>
            <path d="M100 18 L142 34 L172 66 L182 100 L172 134 L142 166 L100 182 L58 166 L28 134 L18 100 L28 66 L58 34Z" fill="none" stroke="url(#hg)" strokeWidth="7" strokeLinejoin="round" />
            <path d="M100 40 L150 100 L100 160 L50 100Z" fill="none" stroke="url(#hg)" strokeWidth="3" opacity="0.55" />
            <circle cx="100" cy="100" r="58" fill="none" stroke="#00d4ff" strokeWidth="2" strokeDasharray="6 10" opacity="0.6" />
          </svg>
          <svg className="ring2" viewBox="0 0 200 200">
            <path d="M70 70 L130 130 M130 70 L70 130" stroke="#ff2e63" strokeWidth="14" strokeLinecap="round" />
            <circle cx="100" cy="100" r="12" fill="#06070c" stroke="#eef2ff" strokeWidth="5" />
          </svg>
        </div>
      </div>

      {data.alerts.length > 0 && (
        <div className="stack" style={{ marginBottom: 18 }}>
          {data.alerts.map((a, i) => (
            <div key={i} className={`alert ${a.level === 'warning' ? 'warn' : ''}`} style={{ cursor: a.action ? 'pointer' : 'default' }} onClick={() => a.action && navigate(a.action)}>
              {a.level === 'warning' ? <AlertTriangle size={16} /> : <Info size={16} />}
              <div style={{ flex: 1 }}>{a.key ? tr(a.key, ...(a.args ?? [])) : a.text}</div>
              {a.action && <span className="small" style={{ color: 'var(--accent-text)' }}>{tr("Ver →")}</span>}
            </div>
          ))}
        </div>
      )}

      <div className="grid cols-4" style={{ marginBottom: 18 }}>
        {stats.map((s) => (
          <div key={s.label} className="card stat" style={{ cursor: 'pointer', ['--c' as any]: s.color }} onClick={() => navigate(s.to)}>
            <div className="stat-icon">
              <s.icon size={17} />
            </div>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{s.value}</div>
            {s.foot && <div className="stat-foot">{s.foot}</div>}
          </div>
        ))}
      </div>

      <div className="quick-actions" style={{ marginBottom: 22 }}>
        {quick.map((q) => (
          <button key={q.t} className="quick" onClick={() => navigate(q.to)}>
            <div className="qi">
              <q.i size={17} />
            </div>
            <div className="qt">{q.t}</div>
            <div className="qd">{q.d}</div>
          </button>
        ))}
      </div>

      <div className="grid" style={{ gridTemplateColumns: '1.4fr 1fr' }}>
        <div className="panel">
          <div className="panel-head">
            <h2>{tr("Últimos Beyblades añadidos")}</h2>
            <div className="actions">
              <button className="btn sm ghost" onClick={() => navigate('/coleccion')}>
                {tr("Ver colección")}
              </button>
            </div>
          </div>
          {data.recentBeyblades.length === 0 ? (
            <Empty icon={<Disc3 size={24} />} title={tr("Tu colección está vacía")} action={<button className="btn primary" onClick={() => navigate('/anadir')}><PackagePlus size={16} /> {tr("Añadir mi primer pack")}</button>}>
              {tr("Registra un pack y la aplicación guardará su montaje original de fábrica y cada pieza física.")}
            </Empty>
          ) : (
            <div className="list">
              {data.recentBeyblades.map((b) => (
                <div key={b.id} className="list-item clickable" onClick={() => navigate(`/coleccion/beyblade/${b.id}`)}>
                  <div className="thumb">
                    <VaultImg imageId={b.imageId} url={b.imageUrl} thumb />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row" style={{ gap: 6 }}>
                      <b>{b.name}</b>
                      {b.favorite && <Star size={13} fill="var(--warn)" color="var(--warn)" />}
                    </div>
                    <div className="small muted ellipsis">{b.currentText}</div>
                  </div>
                  {!b.isOriginal && b.hasOriginal && <span className="badge warn">{tr("Modificado")}</span>}
                  <BrandBadge brandId={b.brandId} />
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2>{tr("Últimas modificaciones")}</h2>
            <div className="actions">
              <button className="btn sm ghost" onClick={() => navigate('/historial')}>
                {tr("Historial")}
              </button>
            </div>
          </div>
          {data.recentHistory.length === 0 ? (
            <div className="muted small">{tr("Todavía no hay actividad.")}</div>
          ) : (
            <div className="list">
              {data.recentHistory.map((h) => (
                <div key={h.id} className="list-item" style={{ alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="small" style={{ fontWeight: 600 }}>
                      {tr(HISTORY_ACTION_LABEL[h.action] ?? h.action)}
                    </div>
                    <div className="small muted" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {h.summary}
                    </div>
                  </div>
                  <span className="small muted" style={{ whiteSpace: 'nowrap' }}>
                    {fmtRelative(h.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
          <div className="divider" />
          <div className="row small muted">
            <Heart size={13} /> {tr("Catálogo:")} {data.catalog.products} {tr("productos ·")} {data.catalog.parts} {tr("piezas")}
            <span className="spacer" />
            {data.lastBackup ? tr("Última copia {0}", fmtRelative(data.lastBackup)) : tr("Sin copias todavía")}
          </div>
        </div>
      </div>
    </div>
  );
}
