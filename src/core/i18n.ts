/**
 * Traducción de los textos generados por el núcleo (historial, errores, descripciones).
 * Usa los mismos diccionarios que la interfaz; el español es la clave.
 */
import en from '../shared/i18n/en.json';
import ja from '../shared/i18n/ja.json';
import zh from '../shared/i18n/zh.json';

type Lang = 'es' | 'en' | 'ja' | 'zh';
const DICTS: Record<Lang, Record<string, string>> = { es: {}, en, ja, zh };
let current: Lang = 'es';

export function setCoreLanguage(lang: string | null | undefined) {
  if (lang && lang in DICTS) current = lang as Lang;
}
export const getCoreLanguage = () => current;

export function tc(key: string, ...args: unknown[]): string {
  let s = current === 'es' ? key : DICTS[current][key] ?? key;
  if (args.length) s = s.replace(/\{(\d+)\}/g, (_m, i) => (args[Number(i)] === undefined || args[Number(i)] === null ? '' : String(args[Number(i)])));
  return s;
}
