import React from 'react';
import { VaultImg } from './ui';
import { KIND_LABEL, type Slot } from '../../shared/constants';
import { t as tr } from '../i18n';

/** Orden físico de arriba a abajo de una peonza Beyblade X. */
const STACK_ORDER: Slot[] = ['lock_chip', 'over_blade', 'metal_blade', 'main_blade', 'blade', 'ratchet_blade', 'assist_blade', 'ratchet', 'ratchet_bit', 'bit'];

export interface ExplodedPart {
  slot: Slot;
  name: string;
  abbreviation?: string | null;
  imageId?: number | null;
  imageUrl?: string | null;
  extra?: React.ReactNode;
}

/**
 * Vista despiezada al estilo videojuego: cada pieza flota separada en su capa
 * (arriba la parte superior, en medio el Ratchet, abajo el Bit) con su etiqueta.
 */
export function ExplodedView({ parts, size = 'lg', labels = true }: { parts: ExplodedPart[]; size?: 'sm' | 'lg'; labels?: boolean }) {
  const ordered = [...parts].sort((a, b) => STACK_ORDER.indexOf(a.slot) - STACK_ORDER.indexOf(b.slot));
  if (!ordered.length) return <div className="exploded empty muted small">{tr('Sin piezas')}</div>;
  return (
    <div className={`exploded ${size}`}>
      <div className="exploded-axis" />
      {ordered.map((p, i) => (
        <div key={p.slot} className={`layer layer-${p.slot}`} style={{ animationDelay: `${i * 90}ms` }}>
          <div className="layer-img">
            <VaultImg imageId={p.imageId} url={p.imageUrl} thumb={size === 'sm'} alt={p.name} icon={<span className="layer-ph">{p.abbreviation || p.name.slice(0, 2)}</span>} />
          </div>
          {labels && (
            <div className="layer-label">
              <span className="layer-kind">{tr(KIND_LABEL[p.slot])}</span>
              <span className="layer-name">
                {p.name}
                {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
              </span>
              {p.extra}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
