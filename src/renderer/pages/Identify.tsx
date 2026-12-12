import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ExternalLink, Search } from 'lucide-react';
import { call, imgSrc } from '../lib/api';
import { useData, useDebounced, useLocalState } from '../lib/hooks';
import { kindLabel } from '../lib/format';
import { BrandBadge, Empty, Lightbox, Loading, Modal, Tabs, VaultImg } from '../components/ui';
import type { Family } from '../../shared/constants';

import { WishButton } from '../components/WishButton';
import { t as tr } from '../i18n';

/**
 * Identificación visual de piezas: galería con imagen, nombre, abreviatura, descripción,
 * packs que la incluyen y unidades que tengo.
 *
 * Arquitectura preparada para reconocimiento por foto (futuro): las fotos del usuario ya se
 * guardan en la tabla images y cada pieza del catálogo tiene image_id/image_url; un módulo de
 * reconocimiento sólo tendría que devolver candidatos (part_id + confianza) para mostrarlos aquí.
 */
export function IdentifyPage() {
  const [family, setFamily] = useLocalState<Family>('identifyFamily', 'bit');
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 120);
  const [owned, setOwned] = useState(false);
  const [system, setSystem] = useState('');
  const [sel, setSel] = useState<number | null>(null);
  const { data: parts, loading } = useData(() => call('catalog.parts', { family, search: dq || undefined, ownedOnly: owned, system: system || undefined, limit: 2000 }), [family, dq, owned, system]);
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{tr("Identificar piezas")}</h1>
          <div className="subtitle">{tr("Galería visual para reconocer Bits, Ratchets y Blades sin memorizar nombres.")}</div>
        </div>
      </div>
      <Tabs
        value={family}
        onChange={setFamily}
        items={[
          { key: 'bit' as Family, label: tr("Bits") },
          { key: 'ratchet' as Family, label: tr("Ratchets") },
          { key: 'blade' as Family, label: tr("Blades") },
        ]}
      />
      <div className="toolbar">
        <div className="input-icon" style={{ flex: 1, maxWidth: 360 }}>
          <Search size={15} />
          <input className="input" placeholder={tr("Nombre o abreviatura (LF, H, 9-60…)")} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" value={system} onChange={(e) => setSystem(e.target.value)}>
          <option value="">{tr("BX, UX y CX")}</option>
          <option value="BX">{tr("BX")}</option>
          <option value="UX">{tr("UX")}</option>
          <option value="CX">{tr("CX")}</option>
        </select>
        <label className="check">
          <input type="checkbox" checked={owned} onChange={(e) => setOwned(e.target.checked)} /> {tr("Sólo las que tengo")}
        </label>
        <span className="spacer" />
        <button className="btn" disabled title={tr("Función futura: la arquitectura está preparada")}>
          <Camera size={15} /> {tr("Identificar por foto (próximamente)")}
        </button>
      </div>
      {loading && !parts ? (
        <Loading />
      ) : !parts?.length ? (
        <Empty title={tr("No hay piezas que mostrar")}>{tr("Actualiza el catálogo o quita filtros.")}</Empty>
      ) : (
        <div className="gallery">
          {parts.map((p) => (
            <div key={p.id} className="gallery-item" onClick={() => setSel(p.id)}>
              <div className="gimg">
                <VaultImg imageId={p.imageId} url={p.imageUrl} thumb alt={p.name} />
              </div>
              <div className="row" style={{ justifyContent: 'center', gap: 6 }}>
                <b>{p.name}</b>
                {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
              </div>
              <div className="small muted">
                {p.partType ?? kindLabel(p.kind)}
                {p.system ? ` · ${p.system}` : ''}
              </div>
              <span className={`badge ${p.ownedCount ? 'accent' : ''}`}>{p.ownedCount ? tr("Tienes {0}", p.ownedCount) : tr("No la tienes")}</span>
            </div>
          ))}
        </div>
      )}
      {sel && <PartQuickView id={sel} onClose={() => setSel(null)} />}
    </div>
  );
}

function PartQuickView({ id, onClose }: { id: number; onClose: () => void }) {
  const { data } = useData(() => call('catalog.part', id), [id]);
  const navigate = useNavigate();
  const [zoom, setZoom] = useState(false);
  if (!data) return null;
  const p = data.part;
  const src = imgSrc(p.imageId) ?? p.imageUrl;
  return (
    <Modal
      title={
        <span className="row" style={{ gap: 8 }}>
          {p.name} {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
        </span>
      }
      size="lg"
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={() => navigate(`/catalogo/pieza/${id}`)}>
          <ExternalLink size={14} /> {tr("Ficha completa")}
        </button>
      }
    >
      <div className="grid" style={{ gridTemplateColumns: '240px 1fr' }}>
        <div className="hero-media" onClick={() => src && setZoom(true)}>
          <VaultImg imageId={p.imageId} url={p.imageUrl} alt={p.name} />
        </div>
        <div className="stack">
          <div>
            <span className="badge">{kindLabel(p.kind)}</span> {p.partType && <span className="badge">{p.partType}</span>} {p.system && <span className="badge">{p.system}</span>}
          </div>
          {p.westernName && (
            <div>
              <span className="muted">{tr("Nombre Hasbro:")}</span> {p.westernName}
            </div>
          )}
          {p.description ? <div>{p.description}</div> : <div className="muted">{tr("Sin descripción en las fuentes.")}</div>}
          <div>
            <b>{p.ownedCount}</b> {tr("unidad(es) en tu inventario ·")} {p.freeCount} {tr("libres")}
          </div>
          <div>
            <div className="label" style={{ marginBottom: 6 }}>
              {tr("Packs que la incluyen")}
            </div>
            <div className="stack" style={{ gap: 6, maxHeight: 220, overflow: 'auto' }}>
              {data.products.slice(0, 30).map((pr: any, i: number) => (
                <div key={i} className="row" style={{ gap: 6 }}>
                  <WishButton productId={pr.id} wished={!!pr.wished} />
                  <BrandBadge brandId={pr.brand_id} />
                  <span className="mono small">{pr.product_code}</span>
                  <span className="small">{pr.name}</span>
                </div>
              ))}
              {!data.products.length && <span className="muted small">{tr("No registrado en ningún pack.")}</span>}
            </div>
          </div>
        </div>
      </div>
      {zoom && src && <Lightbox src={src} onClose={() => setZoom(false)} />}
    </Modal>
  );
}
