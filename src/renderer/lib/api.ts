import type { VaultApi } from '../../core/app';
import { t } from '../i18n';

type NativeApi = {
  'dialog.open': (opts: { title?: string; filters?: { name: string; extensions: string[] }[]; directory?: boolean }) => string | null;
  'dialog.save': (opts: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) => string | null;
  'shell.openPath': (p: string) => string;
  'shell.showItem': (p: string) => void;
  'shell.openExternal': (url: string) => void;
  'window.setTheme': (theme: 'dark' | 'light') => void;
  'update.canInstall': () => boolean;
  'update.download': () => { version: string; verified: boolean };
  'update.restart': () => boolean;
  'window.captureToFile': (rect: { x: number; y: number; width: number; height: number }, defaultName: string) => string | null;
  'window.captureToClipboard': (rect: { x: number; y: number; width: number; height: number }) => boolean;
};

export type Api = VaultApi & NativeApi;
export type Method = keyof Api;
type Ret<K extends Method> = Awaited<ReturnType<Api[K]>>;

declare global {
  interface Window {
    vault: {
      call: (method: string, args: unknown[]) => Promise<{ ok: true; data: any } | { ok: false; error: { code: string; message: string; details?: any } }>;
      onProgress: (cb: (m: string) => void) => () => void;
      onEvent: (cb: (ev: any) => void) => () => void;
    };
  }
}

export class ApiError extends Error {
  code: string;
  details?: any;
  constructor(code: string, message: string, details?: any) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

const listeners = new Set<() => void>();
/** Notifica a todas las vistas que los datos han cambiado. */
export function invalidate() {
  for (const l of listeners) l();
}
export function onInvalidate(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

const READ_PREFIXES = ['app.', 'settings.get', 'catalog.counts', 'catalog.parts', 'catalog.part', 'catalog.beyblades', 'catalog.beyblade', 'catalog.products', 'catalog.product', 'catalog.sources', 'catalog.previewFile', 'sync.staging', 'sync.stagingCounts', 'sync.history', 'sync.running', 'collection.packs', 'collection.pack', 'collection.beyblades', 'collection.beyblade', 'collection.series', 'assembly.check', 'assembly.previewRestore', 'assembly.previewDisassemble', 'assembly.compare', 'inventory.pieces', 'inventory.piece', 'inventory.availability', 'builds.list', 'builds.get', 'builds.shared', 'builds.mountedOn', 'builds.compare', 'history.', 'tags.list', 'tags.get', 'backup.list', 'backup.inspect', 'backup.integrity', 'meta.status', 'meta.running', 'meta.combos', 'meta.blades', 'meta.tournaments', 'meta.tournament', 'meta.bestBuys', 'update.canInstall', 'dialog.', 'shell.', 'window.'];

function isRead(m: string) {
  return READ_PREFIXES.some((p) => (p.endsWith('.') ? m.startsWith(p) : m === p));
}

export async function call<K extends Method>(method: K, ...args: Parameters<Api[K]>): Promise<Ret<K>> {
  if (!window.vault) throw new ApiError('no_bridge', t('La interfaz no está conectada con la aplicación (¿se ha abierto fuera de Beyblade X Vault?)'));
  const r = await window.vault.call(method as string, args as unknown[]);
  if (!r.ok) throw new ApiError(r.error.code, t(r.error.message), r.error.details);
  if (!isRead(method as string)) invalidate();
  return r.data as Ret<K>;
}

export const imgSrc = (id: number | null | undefined, thumb = false) => (id ? `vault-img://image/${id}${thumb ? '?thumb=1' : ''}` : null);
