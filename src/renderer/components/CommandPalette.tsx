import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Boxes, FlaskConical, Library, Package, Puzzle, Search } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { kindLabel } from '../lib/format';
import { StateBadge, VaultImg } from './ui';

import { t as tr } from '../i18n';

interface Item {
  key: string;
  group: string;
  title: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  thumb?: { imageId?: number | null; url?: string | null };
  icon?: React.ReactNode;
  to: string;
}

/** Buscador global (Ctrl+K). Funciona sin Internet: busca en la base de datos local. */
export function CommandPalette({ onClose }: { onClose: () => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 140);
  const navigate = useNavigate();
  const [sel, setSel] = useState(0);
  const { data } = useData(() => (dq.trim() ? call('app.search', dq) : Promise.resolve(null)), [dq]);

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    const out: Item[] = [];
    for (const p of data.parts.slice(0, 6))
      out.push({
        key: 'p' + p.id,
        group: 'Piezas del catálogo',
        title: (
          <span className="row" style={{ gap: 6 }}>
            <b>{p.name}</b> {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
          </span>
        ),
        sub: `${kindLabel(p.kind)}${p.westernName ? ' · Hasbro: ' + p.westernName : ''}`,
        right: <span className="small muted">{p.ownedCount ? tr("tienes {0} ({1} libres)", p.ownedCount, p.freeCount) : tr("no tienes")}</span>,
        thumb: { imageId: p.imageId, url: p.imageUrl },
        to: `/catalogo/pieza/${p.id}`,
      });
    for (const p of data.pieces.slice(0, 8))
      out.push({
        key: 'u' + p.id,
        group: 'Mis unidades físicas',
        title: (
          <span>
            <span className="mono">{p.code}</span> · {p.partName}
          </span>
        ),
        sub: p.mountedBeybladeName ? `Montada en ${p.mountedBeybladeName}` : p.originPackName ? `De ${p.originPackName}` : undefined,
        right: <StateBadge state={p.state} />,
        icon: <Puzzle size={16} />,
        to: `/inventario/pieza/${p.id}`,
      });
    for (const b of data.beyblades.slice(0, 6))
      out.push({ key: 'b' + b.id, group: 'Mis Beyblades', title: b.name, sub: b.currentText, thumb: { imageId: b.imageId, url: b.imageUrl }, to: `/coleccion/beyblade/${b.id}` });
    for (const p of data.packs.slice(0, 4)) out.push({ key: 'k' + p.id, group: 'Mis packs', title: p.name, sub: p.productCode ?? undefined, icon: <Package size={16} />, to: `/coleccion/pack/${p.id}` });
    for (const b of data.builds.slice(0, 5)) out.push({ key: 'x' + b.id, group: 'Builds', title: b.name, sub: b.configText, icon: <FlaskConical size={16} />, to: `/builds/${b.id}` });
    for (const p of data.products.slice(0, 6))
      out.push({ key: 'c' + p.id, group: 'Catálogo: packs', title: p.name, sub: p.productCode ?? undefined, thumb: { imageId: p.imageId, url: p.imageUrl }, to: `/catalogo/producto/${p.id}` });
    out.push({ key: 'all', group: 'Más', title: `Ver todos los resultados de "${dq}"`, icon: <ArrowRight size={16} />, to: `/buscar?q=${encodeURIComponent(dq)}` });
    return out;
  }, [data, dq]);

  useEffect(() => setSel(0), [items.length]);
  const go = (it: Item) => {
    navigate(it.to);
    onClose();
  };

  let lastGroup = '';
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal palette">
        <div className="palette-input">
          <Search size={18} color="var(--muted)" />
          <input
            autoFocus
            placeholder={tr("Busca por nombre, abreviatura (LF, H…), código (9-60, WR-001), color o marca")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              else if (e.key === 'ArrowDown') (e.preventDefault(), setSel((s) => Math.min(s + 1, items.length - 1)));
              else if (e.key === 'ArrowUp') (e.preventDefault(), setSel((s) => Math.max(s - 1, 0)));
              else if (e.key === 'Enter') {
                if (items[sel]) go(items[sel]);
                else if (q.trim()) (navigate(`/buscar?q=${encodeURIComponent(q)}`), onClose());
              }
            }}
          />
          <kbd>{tr("Esc")}</kbd>
        </div>
        <div className="results">
          {!q.trim() && (
            <div className="muted small" style={{ padding: 14 }}>
              {tr("Ejemplos:")} <b>{tr("Hexa")}</b>, <b>9-60</b>, <b>{tr("Wizard Rod")}</b>, <b>{tr("Ball")}</b>, <b>{tr("BIT-B-001")}</b>, <b>{tr("rojo")}</b>{tr(". Navegación:")} <kbd>↑</kbd> <kbd>↓</kbd> <kbd>{tr("Enter")}</kbd>
              <div className="divider" />
              <div className="row" style={{ gap: 14 }}>
                <span>
                  <kbd>{tr("Ctrl N")}</kbd> {tr("Añadir pack")}
                </span>
                <span>
                  <kbd>{tr("Ctrl B")}</kbd> {tr("Nueva build")}
                </span>
                <span>
                  <kbd>{tr("Ctrl 1-9")}</kbd> {tr("Secciones")}
                </span>
                <span>
                  <kbd>{tr("Ctrl ,")}</kbd> {tr("Ajustes")}
                </span>
              </div>
            </div>
          )}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? <div className="group-title">{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <React.Fragment key={it.key}>
                {header}
                <div className={`result ${i === sel ? 'sel' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => go(it)}>
                  {it.thumb ? (
                    <div className="thumb" style={{ width: 32, height: 32 }}>
                      <VaultImg imageId={it.thumb.imageId} url={it.thumb.url} thumb icon={<Library size={14} />} />
                    </div>
                  ) : (
                    <div className="thumb" style={{ width: 32, height: 32 }}>
                      {it.icon ?? <Boxes size={16} />}
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="ellipsis">{it.title}</div>
                    {it.sub && <div className="small muted ellipsis">{it.sub}</div>}
                  </div>
                  {it.right}
                </div>
              </React.Fragment>
            );
          })}
          {q.trim() && data && items.length <= 1 && <div className="muted" style={{ padding: 14 }}>{tr("Sin coincidencias en tu colección ni en el catálogo.")}</div>}
        </div>
      </div>
    </div>
  );
}
