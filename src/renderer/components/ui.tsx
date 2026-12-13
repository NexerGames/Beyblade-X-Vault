import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Box, CheckCircle2, Info, Loader2, ShieldCheck, Star, X, XCircle } from 'lucide-react';
import { imgSrc } from '../lib/api';
import { brandName, stateLabel } from '../lib/format';
import { VERIFICATION_LABEL } from '../../shared/constants';

import { t as tr } from '../i18n';

// ------------------------------------------------------------------ Modal

export function Modal(props: { title: React.ReactNode; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl'; icon?: React.ReactNode }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), props.onClose());
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [props.onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className={`modal ${props.size ?? ''}`} role="dialog" aria-modal="true">
        <div className="modal-head">
          {props.icon}
          <h2>{props.title}</h2>
          <div className="spacer" />
          <button className="btn ghost sm icon" onClick={props.onClose} title={tr("Cerrar (Esc)")}>
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-foot">{props.footer}</div>}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Toasts

type Toast = { id: number; kind: 'ok' | 'error' | 'info'; text: string };
const ToastCtx = createContext<(kind: Toast['kind'], text: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((kind: Toast['kind'], text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 8000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))}>
            {t.kind === 'ok' ? <CheckCircle2 size={18} /> : t.kind === 'error' ? <XCircle size={18} /> : <Info size={18} />}
            <div>{t.text}</div>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ------------------------------------------------------------------ Confirmación

interface ConfirmOpts {
  title: string;
  message: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  /** Texto que el usuario debe escribir para confirmar acciones destructivas. */
  typeToConfirm?: string;
}
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmCtx);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const [typed, setTyped] = useState('');
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => (setTyped(''), setState({ ...o, resolve }))), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  const blocked = !!state?.typeToConfirm && typed.trim() !== state.typeToConfirm;
  return (
    <ConfirmCtx.Provider value={confirm}>
      {children}
      {state && (
        <Modal
          title={state.title}
          onClose={() => close(false)}
          icon={state.danger ? <AlertTriangle size={20} color="var(--danger)" /> : <Info size={20} color="var(--accent)" />}
          footer={
            <>
              <button className="btn" onClick={() => close(false)}>
                {state.cancelText ?? tr("Cancelar")}
              </button>
              <button className={`btn ${state.danger ? 'danger solid' : 'primary'}`} disabled={blocked} onClick={() => close(true)} autoFocus>
                {state.confirmText ?? tr("Confirmar")}
              </button>
            </>
          }
        >
          <div className="stack">
            <div>{state.message}</div>
            {state.typeToConfirm && (
              <div className="field">
                <label>
                  {tr("Escribe")} <b>{state.typeToConfirm}</b> {tr("para confirmar")}
                </label>
                <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
              </div>
            )}
          </div>
        </Modal>
      )}
    </ConfirmCtx.Provider>
  );
}

// ------------------------------------------------------------------ Imágenes

export function VaultImg({ imageId, url, alt, thumb, icon }: { imageId?: number | null; url?: string | null; alt?: string; thumb?: boolean; icon?: React.ReactNode }) {
  const src = imgSrc(imageId, thumb) ?? url ?? null;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (!src || failed)
    return (
      <div className="ph" aria-label={alt}>
        {icon ?? <BeyGlyph />}
      </div>
    );
  return <img src={src} alt={alt ?? ''} loading="lazy" draggable={false} onError={() => setFailed(true)} referrerPolicy="no-referrer" />;
}

/** Marcador de posición: silueta estilizada de una peonza. */
export function BeyGlyph({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M24 6 33 10 40 18 40 26 33 33 24 36 15 33 8 26 8 18 15 10Z" />
      <path d="M24 13 30 16 33 22 30 28 24 30 18 28 15 22 18 16Z" />
      <circle cx="24" cy="22" r="2.6" />
      <path d="M20 36 24 43 28 36" />
    </svg>
  );
}

export function Lightbox({ src, onClose }: { src: string; onClose: () => void }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="lightbox" onClick={onClose}>
      <img src={src} alt="" />
    </div>
  );
}

// ------------------------------------------------------------------ Insignias

export function BrandBadge({ brandId }: { brandId: number }) {
  return <span className={`badge ${brandId === 1 ? 'tt' : brandId === 2 ? 'hasbro' : ''}`}>{brandName(brandId)}</span>;
}

export function StateBadge({ state }: { state: string }) {
  return (
    <span className={`badge ${state}`}>
      <span className="dot" />
      {stateLabel(state)}
    </span>
  );
}

export function VerificationBadge({ v }: { v: string }) {
  if (v === 'complete')
    return (
      <span className="badge ok" title={tr("Datos completos según la fuente")}>
        <ShieldCheck size={12} /> {tr("Verificado")}
      </span>
    );
  return <span className={`badge ${v === 'pending' ? 'pending' : 'accent'}`}>{tr(VERIFICATION_LABEL[v] ?? v)}</span>;
}

export function FavButton({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button className="btn ghost sm icon" title={value ? tr("Quitar de favoritos") : tr("Marcar como favorito")} onClick={(e) => (e.stopPropagation(), onChange(!value))}>
      <Star size={16} fill={value ? 'var(--warn)' : 'none'} color={value ? 'var(--warn)' : 'currentColor'} />
    </button>
  );
}

// ------------------------------------------------------------------ Varios

export function Spinner({ size = 16 }: { size?: number }) {
  return <Loader2 size={size} className="spin" />;
}

export function Loading() {
  return (
    <div className="stack" style={{ padding: 10 }}>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton" style={{ height: 54 }} />
      ))}
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: React.ReactNode; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon ?? <Box size={24} />}</div>
      <h3>{title}</h3>
      {children && <div style={{ maxWidth: 460 }}>{children}</div>}
      {action}
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { key: T; label: React.ReactNode; count?: number; icon?: React.ReactNode }[] }) {
  return (
    <div className="tabs">
      {items.map((i) => (
        <button key={i.key} className={`tab ${value === i.key ? 'active' : ''}`} onClick={() => onChange(i.key)}>
          {i.icon}
          {i.label}
          {i.count !== undefined && <span className="n">{i.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, className }: { label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={`field ${className ?? ''}`}>
      <label>{label}</label>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'danger' | 'ok'; children: React.ReactNode }) {
  const Icon = kind === 'ok' ? CheckCircle2 : kind === 'info' ? Info : AlertTriangle;
  return (
    <div className={`alert ${kind === 'info' ? '' : kind}`}>
      <Icon size={16} />
      <div>{children}</div>
    </div>
  );
}

export function TagInput({ value, onChange, suggestions = [] }: { value: string[]; onChange: (v: string[]) => void; suggestions?: string[] }) {
  const [text, setText] = useState('');
  const add = (t: string) => {
    const v = t.trim();
    if (v && !value.some((x) => x.toLowerCase() === v.toLowerCase())) onChange([...value, v]);
    setText('');
  };
  return (
    <div className="tag-input">
      {value.map((t) => (
        <span className="tag" key={t}>
          {t}
          <button onClick={() => onChange(value.filter((x) => x !== t))} title={tr("Quitar")}>
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        list="tag-suggestions"
        value={text}
        placeholder={value.length ? '' : tr("Añadir etiqueta y pulsar Enter")}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add(text);
          } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1));
        }}
        onBlur={() => text && add(text)}
      />
      <datalist id="tag-suggestions">
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  );
}

export function Bars({ rows, format }: { rows: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <div className="muted small">{tr("Sin datos todavía")}</div>;
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span className="ellipsis" title={r.label}>
            {r.label}
          </span>
          <div className="bar-track">
            <div className="bar-fill" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
          <span className="muted" style={{ textAlign: 'right' }}>
            {format ? format(r.value) : r.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export function useClickOutside(ref: React.RefObject<HTMLElement | null>, cb: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && cb();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, cb]);
}

export function useErrorHandler() {
  const toast = useToast();
  return useCallback((e: any) => toast('error', e?.message ?? String(e)), [toast]);
}

export const noop = () => {};
export { useRef };
