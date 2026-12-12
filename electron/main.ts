/**
 * Proceso principal de Electron.
 * - Resuelve la carpeta de datos (portable junto al .exe, o %APPDATA%).
 * - Abre la base de datos (VaultApp) y publica su API por IPC (un único canal con lista blanca).
 * - Sirve las imágenes guardadas en SQLite mediante el protocolo vault-img://
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, protocol, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { VaultApp, createApi, type VaultApi } from '../src/core/app';
import { VaultError } from '../src/core/util';
import { getImage } from '../src/core/services/misc';
import type { FetchLike } from '../src/core/sync/http';

const isDev = !app.isPackaged;
const PORTABLE_FOLDER = 'BeybladeXVault-Data';

protocol.registerSchemesAsPrivileged([{ scheme: 'vault-img', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: false } }]);

function canWrite(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.rmSync(probe);
    return true;
  } catch {
    return false;
  }
}

function resolvePaths() {
  const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));
  let dataDir: string;
  let portable = false;
  if (isDev) {
    dataDir = path.resolve(process.cwd(), '.devdata');
  } else if (fs.existsSync(path.join(exeDir, PORTABLE_FOLDER)) && canWrite(path.join(exeDir, PORTABLE_FOLDER))) {
    // Modo portable: los datos viajan con el ejecutable.
    dataDir = path.join(exeDir, PORTABLE_FOLDER);
    portable = true;
  } else {
    // Modo estándar: carpeta persistente del usuario (no depende de dónde esté el .exe).
    dataDir = path.join(app.getPath('appData'), 'Beyblade X Vault');
  }
  const seedPath = isDev ? path.resolve(process.cwd(), 'resources', 'catalog-seed.json') : path.join(process.resourcesPath, 'catalog-seed.json');
  const metaSeedPath = isDev ? path.resolve(process.cwd(), 'resources', 'meta-seed.json') : path.join(process.resourcesPath, 'meta-seed.json');
  return { dataDir, dbPath: path.join(dataDir, 'vault.db'), defaultBackupDir: path.join(dataDir, 'backups'), portable, seedPath, metaSeedPath };
}

const fetchImpl: FetchLike = async (url, init) => {
  const r = await fetch(url, { method: init?.method ?? 'GET', headers: init?.headers, signal: init?.signal, redirect: 'follow' });
  return { ok: r.ok, status: r.status, text: () => r.text() };
};

async function fetchBytes(url: string) {
  if (!/^https:\/\//.test(url)) return null;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ac.signal, headers: { 'User-Agent': 'BeybladeXVault/1.0' } });
    if (!r.ok) return null;
    const mime = (r.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!/^image\/(png|jpeg|webp|gif)$/.test(mime)) return null;
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.byteLength > 8 * 1024 * 1024) return null;
    return { mime, data: buf };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

let win: BrowserWindow | null = null;

// ------------------------------------------------------------------ Seguridad de rutas
// La interfaz sólo puede leer o escribir archivos que el usuario haya elegido en un diálogo
// del sistema, o archivos dentro de la carpeta de datos / copias de la propia aplicación.
const approvedPaths = new Set<string>();
const norm = (p: string) => path.resolve(p).toLowerCase();
const isInside = (p: string, dir: string) => {
  const rel = path.relative(path.resolve(dir), path.resolve(p));
  return !!dir && !rel.startsWith('..') && !path.isAbsolute(rel);
};
function appDirs(): string[] {
  const dirs: string[] = [];
  if (vault) dirs.push(vault.paths.dataDir, vault.backupDir());
  return dirs;
}
function assertSafePath(p: unknown) {
  if (typeof p !== 'string' || !p) throw new VaultError('forbidden', 'Ruta no válida');
  if (approvedPaths.has(norm(p))) return;
  if (appDirs().some((d) => isInside(p, d))) return;
  throw new VaultError('forbidden', 'Por seguridad, sólo se pueden usar archivos elegidos por ti o de la carpeta de la aplicación.');
}
/** Métodos que reciben una ruta y en qué posición. */
const PATH_ARGS: Record<string, number> = {
  'catalog.export': 0, 'catalog.previewFile': 0, 'catalog.importFile': 0,
  'backup.inspect': 0, 'backup.restore': 0, 'backup.delete': 0,
  'data.exportJson': 0, 'data.importJson': 0, 'data.exportCsv': 1,
  'shell.showItem': 0, 'shell.openPath': 0,
};
let vault: VaultApp | null = null;
let api: VaultApi | null = null;

const send = (channel: string, payload: unknown) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};

const DARK = { color: '#0d1017', symbolColor: '#c9d1e3' };
const LIGHT = { color: '#f4f6fb', symbolColor: '#2a3142' };

/** Métodos propios del proceso principal (diálogos y sistema). */
const nativeMethods: Record<string, (...args: any[]) => any> = {
  'dialog.open': async (opts: { title?: string; filters?: { name: string; extensions: string[] }[]; directory?: boolean }) => {
    const r = await dialog.showOpenDialog(win!, { title: opts?.title, filters: opts?.filters, properties: [opts?.directory ? 'openDirectory' : 'openFile'] });
    if (r.canceled) return null;
    approvedPaths.add(norm(r.filePaths[0]));
    return r.filePaths[0];
  },
  'dialog.save': async (opts: { title?: string; defaultPath?: string; filters?: { name: string; extensions: string[] }[] }) => {
    const r = await dialog.showSaveDialog(win!, { title: opts?.title, defaultPath: opts?.defaultPath ? path.join(app.getPath('documents'), opts.defaultPath) : undefined, filters: opts?.filters });
    if (r.canceled || !r.filePath) return null;
    approvedPaths.add(norm(r.filePath));
    return r.filePath;
  },
  // Sólo abre CARPETAS de la aplicación (nunca ejecuta archivos).
  'shell.openPath': (p: string) => {
    if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new VaultError('forbidden', 'Sólo se pueden abrir carpetas de la aplicación');
    return shell.openPath(p);
  },
  'shell.showItem': (p: string) => shell.showItemInFolder(p),
  'shell.openExternal': (url: string) => {
    if (!/^https:\/\//.test(url)) throw new VaultError('invalid', 'Sólo se pueden abrir enlaces https');
    return shell.openExternal(url);
  },
  'window.setTheme': (theme: 'dark' | 'light') => {
    nativeTheme.themeSource = theme;
    try {
      win?.setTitleBarOverlay({ ...(theme === 'light' ? LIGHT : DARK), height: 40 });
    } catch {
      /* sin overlay */
    }
    win?.setBackgroundColor(theme === 'light' ? LIGHT.color : DARK.color);
  },
};

function serializeError(e: unknown) {
  if (e instanceof VaultError) return { code: e.code, message: e.message, details: e.details };
  const msg = (e as Error)?.message ?? String(e);
  if (/UNIQUE constraint failed: current_configurations.piece_id/.test(msg)) return { code: 'conflict', message: 'Esa pieza ya está montada en otro Beyblade.' };
  if (/inmutable|no se puede eliminar/.test(msg)) return { code: 'protected', message: msg };
  if (/FOREIGN KEY/.test(msg)) return { code: 'integrity', message: 'La operación dejaría referencias inválidas y se ha cancelado.' };
  return { code: 'error', message: msg };
}

function registerIpc() {
  ipcMain.handle('vault:call', async (e, method: string, args: unknown[]) => {
    try {
      // Sólo se aceptan llamadas de la propia interfaz de la aplicación.
      const origin = e.senderFrame?.url ?? '';
      if (!(origin.startsWith('file://') || (isDev && origin.startsWith('http://localhost:5173')))) throw new VaultError('forbidden', 'Origen no permitido');
      if (typeof method !== 'string') throw new VaultError('invalid', 'Método no válido');
      if (method === 'settings.set') {
        const v = (Array.isArray(args) ? args[0] : null) as Record<string, string> | null;
        if (v && typeof v.backupDir === 'string' && v.backupDir && !approvedPaths.has(norm(v.backupDir))) throw new VaultError('forbidden', 'La carpeta de copias debe elegirse con el diálogo');
      }
      if (method in PATH_ARGS) {
        const a = Array.isArray(args) ? args : [];
        assertSafePath(a[PATH_ARGS[method]]);
        if (method === 'backup.delete') {
          const f = String(a[0]);
          if (!isInside(f, vault!.backupDir()) || !/^beyblade-x-vault_.*\.db$/i.test(path.basename(f))) throw new VaultError('forbidden', 'Sólo se pueden borrar copias de seguridad de la aplicación');
        }
      }
      const fn = (api as any)?.[method] ?? nativeMethods[method];
      if (typeof fn !== 'function') throw new VaultError('invalid', `Operación desconocida: ${method}`);
      const data = await fn(...(Array.isArray(args) ? args : []));
      return { ok: true, data };
    } catch (e) {
      if (isDev) console.error(method, e);
      return { ok: false, error: serializeError(e) };
    }
  });
}

function createWindow(theme: string) {
  const light = theme === 'light';
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    title: 'Beyblade X Vault',
    backgroundColor: light ? LIGHT.color : DARK.color,
    titleBarStyle: 'hidden',
    titleBarOverlay: { ...(light ? LIGHT : DARK), height: 40 },
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win?.show());
  // Ningún enlace abre ventanas nuevas dentro de la app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    // La ventana nunca navega fuera de la propia aplicación.
    if (!(isDev && url.startsWith('http://localhost:5173')) && !url.startsWith('file://')) e.preventDefault();
  });
  // Ningún permiso del navegador (cámara, micrófono, ubicación, notificaciones…).
  win.webContents.session.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  win.webContents.session.setPermissionCheckHandler(() => false);
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  if (isDev && process.env.VITE_DEV_SERVER_URL) win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  if (isDev) win.webContents.on('before-input-event', (_e, input) => input.key === 'F12' && win?.webContents.toggleDevTools());
}

// Las rutas se resuelven antes del bloqueo de instancia única (el bloqueo depende de userData):
// así el modo portable y el de desarrollo usan su propio perfil y su propio bloqueo,
// sin chocar con otra copia de la app que use otros datos.
const PATHS = resolvePaths();
if (PATHS.portable || isDev) app.setPath('userData', path.join(PATHS.dataDir, 'electron'));

if (!app.requestSingleInstanceLock()) {
  // Una sola instancia: evita dos procesos escribiendo en la misma base de datos.
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const paths = PATHS;
    try {
      vault = new VaultApp(paths, { fetch: fetchImpl, fetchBytes, progress: (m) => send('vault:progress', m), appVersion: app.getVersion() });
      api = createApi(vault);
      vault.startup();
    } catch (e) {
      dialog.showErrorBox(
        'Beyblade X Vault',
        `No se pudo abrir la base de datos en:\n${paths.dbPath}\n\n${(e as Error).message}\n\nTus datos no se han modificado. Puedes restaurar una copia de seguridad desde la carpeta "backups".`,
      );
      app.quit();
      return;
    }

    protocol.handle('vault-img', (req) => {
      try {
        const u = new URL(req.url);
        const id = Number(u.pathname.replace(/^\//, '') || u.hostname);
        const img = vault && Number.isFinite(id) ? getImage(vault.db, id, u.searchParams.get('thumb') === '1') : null;
        if (!img) return new Response('Not found', { status: 404 });
        return new Response(Buffer.from(img.data), { headers: { 'Content-Type': img.mime, 'Cache-Control': 'max-age=31536000, immutable' } });
      } catch {
        return new Response('Error', { status: 500 });
      }
    });

    registerIpc();
    const theme = api['settings.get']().theme;
    nativeTheme.themeSource = theme === 'light' ? 'light' : 'dark';
    createWindow(theme);

    if (vault.startupInfo.autoSyncDue) {
      setTimeout(async () => {
        try {
          const summary = await api!['sync.run']('automatic');
          send('vault:event', { type: 'sync-finished', summary });
          await api!['meta.update']().catch(() => {});
        } catch {
          /* la app sigue funcionando aunque falle */
        }
      }, 6000);
    }
  });

  app.on('window-all-closed', () => {
    try {
      vault?.close();
    } finally {
      app.quit();
    }
  });
}

