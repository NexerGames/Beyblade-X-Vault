import { getLocale, t } from '../i18n';
import { BRAND_NAME, KIND_LABEL, PIECE_STATE_LABEL, PRODUCT_TYPE_LABEL, type PartKind, type PieceState } from '../../shared/constants';

export const fmtDate = (s: string | null | undefined) => {
  if (!s) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, d] = s.split('-');
    return `${d}/${m}/${y}`;
  }
  if (/^\d{4}-\d{2}$/.test(s)) {
    const [y, m] = s.split('-');
    return `${m}/${y}`;
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString(getLocale(), { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export const fmtDateTime = (s: string | null | undefined) => {
  if (!s) return '—';
  const d = new Date(s);
  if (isNaN(d.getTime())) return s;
  return d.toLocaleString(getLocale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export const fmtRelative = (s: string | null | undefined) => {
  if (!s) return '—';
  const diff = (Date.now() - new Date(s).getTime()) / 1000;
  if (diff < 60) return t('hace un momento');
  if (diff < 3600) return t('hace {0} min', Math.floor(diff / 60));
  if (diff < 86400) return t('hace {0} h', Math.floor(diff / 3600));
  if (diff < 86400 * 30) return t('hace {0} días', Math.floor(diff / 86400));
  return fmtDate(s);
};

export const fmtMoney = (cents: number | null | undefined, currency = 'EUR') => {
  if (cents === null || cents === undefined) return '—';
  try {
    return new Intl.NumberFormat(getLocale(), { style: 'currency', currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
};

export const parseMoney = (s: string): number | null => {
  const t = s.trim().replace(/[^\d,.-]/g, '');
  if (!t) return null;
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};

export const centsToInput = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));

export const fmtBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export const brandName = (id: number) => (BRAND_NAME[id] ? t(BRAND_NAME[id]) : '—');
export const kindLabel = (k: string) => t(KIND_LABEL[k as PartKind] ?? k);
export const stateLabel = (s: string) => t(PIECE_STATE_LABEL[s as PieceState] ?? s);
export const productTypeLabel = (p: string) => t(PRODUCT_TYPE_LABEL[p as keyof typeof PRODUCT_TYPE_LABEL] ?? p);
export const todayIso = () => new Date().toISOString().slice(0, 10);
