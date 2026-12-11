import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, Plus, Search } from 'lucide-react';
import { call } from '../lib/api';
import { useData, useDebounced } from '../lib/hooks';
import { KIND_LABEL, LAYOUTS, SLOTS, type PartKind, type Slot } from '../../shared/constants';
import { StateBadge, VaultImg, useClickOutside, useErrorHandler } from './ui';

import { t as tr } from '../i18n';

type CatalogPart = Awaited<ReturnType<typeof call<'catalog.parts'>>>[number];
type Piece = Awaited<ReturnType<typeof call<'inventory.pieces'>>>[number];

/** Selector de pieza del catálogo con búsqueda, abreviaturas, imágenes y unidades que tengo. */
export function PartPicker({
  kind,
  value,
  onChange,
  placeholder,
  allowCreate = true,
  autoFocus,
}: {
  kind: PartKind;
  value: number | null | undefined;
  onChange: (id: number | null, part?: CatalogPart) => void;
  placeholder?: string;
  allowCreate?: boolean;
  autoFocus?: boolean;
}) {
  const [open, setOpen] = useState(!!autoFocus);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 120);
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const onError = useErrorHandler();
  const { data: parts } = useData(() => call('catalog.parts', { kind, search: dq || undefined, limit: 300 }), [kind, dq]);
  const { data: selected } = useData(async () => (value ? (await call('catalog.part', value)).part : null), [value]);
  const [hi, setHi] = useState(0);
  const list = parts ?? [];

  const create = async () => {
    try {
      const id = await call('catalog.createPart', { kind, name: q.trim() });
      onChange(id);
      setOpen(false);
      setQ('');
    } catch (e) {
      onError(e);
    }
  };

  return (
    <div className="picker" ref={ref}>
      <button type="button" className="picker-btn" onClick={() => setOpen((o) => !o)}>
        {selected ? (
          <>
            <div className="thumb" style={{ width: 28, height: 28 }}>
              <VaultImg imageId={selected.imageId} url={selected.imageUrl} thumb icon={<span />} />
            </div>
            <span style={{ fontWeight: 600 }}>{selected.name}</span>
            {selected.abbreviation && <span className="abbr">{selected.abbreviation}</span>}
            <span className="muted small">{selected.ownedCount ? `tienes ${selected.ownedCount}` : tr("no tienes")}</span>
          </>
        ) : (
          <span className="muted">{placeholder ?? tr("Elegir {0}…", KIND_LABEL[kind])}</span>
        )}
        <ChevronDown size={15} style={{ marginLeft: 'auto', color: 'var(--muted)' }} />
      </button>
      {open && (
        <div className="picker-menu">
          <div className="input-icon" style={{ padding: 4 }}>
            <Search size={14} style={{ left: 14 }} />
            <input
              className="input sm"
              autoFocus
              placeholder={tr("Buscar {0} por nombre o abreviatura…", KIND_LABEL[kind])}
              value={q}
              onChange={(e) => (setQ(e.target.value), setHi(0))}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') (e.preventDefault(), setHi((h) => Math.min(h + 1, list.length - 1)));
                else if (e.key === 'ArrowUp') (e.preventDefault(), setHi((h) => Math.max(h - 1, 0)));
                else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (list[hi]) (onChange(list[hi].id, list[hi]), setOpen(false), setQ(''));
                  else if (q.trim() && allowCreate) create();
                }
              }}
            />
          </div>
          {value && (
            <div className="picker-opt muted" onClick={() => (onChange(null), setOpen(false))}>
              {tr("— Quitar selección")}
            </div>
          )}
          {list.map((p, i) => (
            <div key={p.id} className={`picker-opt ${i === hi ? 'sel' : ''}`} onMouseEnter={() => setHi(i)} onClick={() => (onChange(p.id, p), setOpen(false), setQ(''))}>
              <div className="thumb" style={{ width: 30, height: 30 }}>
                <VaultImg imageId={p.imageId} url={p.imageUrl} thumb icon={<span />} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 6 }}>
                  <b>{p.name}</b>
                  {p.abbreviation && <span className="abbr">{p.abbreviation}</span>}
                  {p.system && <span className="badge">{p.system}</span>}
                </div>
                {p.westernName && <div className="small muted">{tr("Hasbro:")} {p.westernName}</div>}
              </div>
              <span className="small muted" style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>
                {p.ownedCount ? tr("{0}/{1} libres", p.freeCount, p.ownedCount) : ''}
              </span>
            </div>
          ))}
          {!list.length && <div className="picker-opt muted">{tr("Sin resultados")}</div>}
          {allowCreate && q.trim() && !list.some((p) => p.name.toLowerCase() === q.trim().toLowerCase()) && (
            <div className="picker-opt" onClick={create}>
              <Plus size={14} /> {tr("Crear \"")}{q.trim()}{tr("\" como")} {tr(KIND_LABEL[kind])} {tr("nueva (pendiente de verificar)")}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Selector de una unidad física concreta. */
export function PiecePicker({
  kind,
  partId,
  value,
  onChange,
  excludeIds = [],
  includeStates,
}: {
  kind: PartKind;
  partId?: number | null;
  value: number | null | undefined;
  onChange: (id: number | null, piece?: Piece) => void;
  excludeIds?: number[];
  includeStates?: string[];
}) {
  const { data } = useData(() => call('inventory.pieces', partId ? { partId } : { kind }), [kind, partId]);
  const pieces = useMemo(() => (data ?? []).filter((p) => !excludeIds.includes(p.id) && (!includeStates || includeStates.includes(p.state))), [data, excludeIds, includeStates]);
  return (
    <select className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null, pieces.find((p) => p.id === Number(e.target.value)))}>
      <option value="">{tr("— Vacío —")}</option>
      {pieces.map((p) => (
        <option key={p.id} value={p.id}>
          {p.code} · {p.partName}
          {p.color ? ` (${p.color})` : ''} — {p.state === 'mounted' ? tr("montada en {0}", p.mountedBeybladeName) : p.state === 'reserved' ? `reservada: ${p.reservedBuildName}` : p.state === 'damaged' ? tr("dañada") : 'libre'}
        </option>
      ))}
    </select>
  );
}

export function PieceStateLine({ piece }: { piece: Piece }) {
  return (
    <span className="row" style={{ gap: 6 }}>
      <StateBadge state={piece.state} />
      {piece.mountedBeybladeName && <span className="small muted">{tr("en")} {piece.mountedBeybladeName}</span>}
      {piece.reservedBuildName && <span className="small muted">{tr("build")} {piece.reservedBuildName}</span>}
    </span>
  );
}

/** Configuración como chips: WizardRod / 5-70 / Ball */
export function ConfigChips({ parts, changed = [] }: { parts: { slot: string; partName: string; abbreviation?: string | null; code?: string | null }[]; changed?: string[] }) {
  if (!parts.length) return <span className="muted small">{tr("Desmontado")}</span>;
  return (
    <div className="config-row">
      {[...parts]
        .sort((a, b) => SLOTS.indexOf(a.slot as Slot) - SLOTS.indexOf(b.slot as Slot))
        .map((p) => (
          <span key={p.slot} className="chip" style={changed.includes(p.slot) ? { borderColor: 'var(--warn)', background: 'var(--warn-soft)' } : undefined} title={tr(KIND_LABEL[p.slot as Slot])}>
            {p.partName}
          </span>
        ))}
    </div>
  );
}

export function LayoutSelect({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  return (
    <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
      {LAYOUTS.map((l) => (
        <option key={l.key} value={l.key}>
          {tr(l.label)}
        </option>
      ))}
    </select>
  );
}

export type { CatalogPart, Piece };
export const layoutSlots = (key: string): Slot[] => LAYOUTS.find((l) => l.key === key)?.slots ?? LAYOUTS[0].slots;
export function SlotLabel({ slot }: { slot: string }) {
  return <span className="slot-kind">{tr(KIND_LABEL[slot as Slot] ?? slot)}</span>;
}
export const _unused = React;
