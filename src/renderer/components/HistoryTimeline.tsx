import React from 'react';
import { ArrowLeftRight, Box, FlaskConical, History, Lock, Package, PlusCircle, RotateCcw, Trash2, Wrench } from 'lucide-react';
import { HISTORY_ACTION_LABEL, KIND_LABEL, type Slot } from '../../shared/constants';
import { fmtDateTime } from '../lib/format';

import { t as tr } from '../i18n';

const ICONS: Record<string, any> = {
  pack_added: Package,
  beyblade_added: PlusCircle,
  piece_added: PlusCircle,
  assembly_changed: Wrench,
  piece_transferred: ArrowLeftRight,
  factory_restored: RotateCcw,
  original_corrected: Lock,
  build_created: FlaskConical,
  build_updated: FlaskConical,
  build_deleted: Trash2,
  pack_deleted: Trash2,
  beyblade_deleted: Trash2,
  piece_deleted: Trash2,
};

function ConfigBox({ label, cfg }: { label: string; cfg: any }) {
  if (!cfg || typeof cfg !== 'object') return null;
  const entries = Object.entries(cfg);
  return (
    <div>
      <div className="dl">{label}</div>
      {entries.length === 0 ? (
        <span className="muted">—</span>
      ) : (
        entries.map(([k, v]) => (
          <div key={k}>
            <span className="muted">{tr(KIND_LABEL[k as Slot] ?? k)}:</span> {v === null || v === undefined ? <i className="muted">{tr("vacío")}</i> : String(v)}
          </div>
        ))
      )}
    </div>
  );
}

export function HistoryTimeline({ items, showBeyblade = true }: { items: any[]; showBeyblade?: boolean }) {
  if (!items.length) return <div className="muted small">{tr("Sin eventos registrados.")}</div>;
  return (
    <div className="timeline">
      {items.map((h) => {
        const Icon = ICONS[h.action] ?? (h.action.startsWith('catalog') ? History : Box);
        const showDiff = (h.before || h.after) && ['assembly_changed', 'piece_transferred', 'factory_restored', 'original_corrected', 'build_updated', 'beyblade_added', 'build_created', 'piece_updated'].includes(h.action);
        return (
          <div key={h.id} className="tl-item">
            <div className="tl-dot">
              <Icon size={11} />
            </div>
            <div className="tl-body">
              <div className="tl-title">{tr(HISTORY_ACTION_LABEL[h.action] ?? h.action)}</div>
              <div className="tl-meta">
                {fmtDateTime(h.createdAt)}
                {showBeyblade && h.beybladeName ? ` · ${h.beybladeName}` : ''}
              </div>
              <div style={{ marginTop: 4 }}>{h.summary}</div>
              {h.pieces?.length > 0 && (
                <div className="row" style={{ gap: 4, marginTop: 6 }}>
                  {h.pieces.slice(0, 12).map((p: any, i: number) => (
                    <span key={i} className="tag mono">
                      {p.code}
                    </span>
                  ))}
                </div>
              )}
              {showDiff && (
                <div className="diff">
                  <ConfigBox label={tr("Antes")} cfg={h.before} />
                  <ConfigBox label={tr("Después")} cfg={h.after} />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
