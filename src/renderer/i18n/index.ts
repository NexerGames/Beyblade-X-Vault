/**
 * Idiomas de la interfaz. El texto en español es la clave; los diccionarios traducen de
 * español a cada idioma. Si falta una traducción se muestra el español (nunca un hueco).
 * Los parámetros se escriben {0}, {1}… dentro de la clave.
 */
import en from '../../shared/i18n/en.json';
import ja from '../../shared/i18n/ja.json';
import zh from '../../shared/i18n/zh.json';

export const LANGUAGES = [
  { code: 'es', name: 'Español', locale: 'es-ES' },
  { code: 'en', name: 'English', locale: 'en-US' },
  { code: 'ja', name: '日本語', locale: 'ja-JP' },
  { code: 'zh', name: '中文（简体）', locale: 'zh-CN' },
] as const;
export type Lang = (typeof LANGUAGES)[number]['code'];

const DICTS: Record<Lang, Record<string, string>> = { es: {}, en, ja, zh };
const STORAGE_KEY = 'bxv:language';

export function detectLanguage(): Lang {
  const nav = (navigator.language || 'en').toLowerCase();
  if (nav.startsWith('es')) return 'es';
  if (nav.startsWith('ja')) return 'ja';
  if (nav.startsWith('zh')) return 'zh';
  return 'en';
}

function initial(): Lang {
  const saved = localStorage.getItem(STORAGE_KEY) as Lang | null;
  return saved && saved in DICTS ? saved : detectLanguage();
}

let current: Lang = initial();
document.documentElement.lang = current;

export const getLanguage = () => current;
export const getLocale = () => LANGUAGES.find((l) => l.code === current)!.locale;

/** Guarda el idioma y recarga la interfaz para que todo (también las constantes) se traduzca. */
export function setLanguage(lang: Lang, reload = true) {
  if (!(lang in DICTS)) return;
  localStorage.setItem(STORAGE_KEY, lang);
  if (lang !== current && reload) location.reload();
  current = lang;
}

/** Traduce un texto en español al idioma actual. */
export function t(key: string, ...args: unknown[]): string {
  let s = current === 'es' ? key : DICTS[current][key] ?? key;
  if (args.length) s = s.replace(/\{(\d+)\}/g, (m, i) => (args[Number(i)] === undefined || args[Number(i)] === null ? '' : String(args[Number(i)])));
  return s;
}
