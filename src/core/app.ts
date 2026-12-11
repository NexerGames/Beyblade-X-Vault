/**
 * VaultApp: posee la base de datos, gestiona rutas, arranque, copias y restauraciones,
 * y expone la API (createApi) que el proceso principal publica por IPC.
 * No depende de Electron: se puede probar con Node directamente.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Db, openDb } from './db';
import { VaultError } from './util';
import { MIGRATIONS } from './schema';
import * as catalog from './services/catalog';
import * as collection from './services/collection';
import * as inventory from './services/inventory';
import * as assembly from './services/assembly';
import * as builds from './services/builds';
import * as misc from './services/misc';
import * as backup from './services/backup';
import { listHistory, logEvent, type HistoryFilter } from './services/history';
import * as engine from './sync/engine';
import { csvToCatalog, exportCatalog, validateCatalogFile } from './catalog/catalogFile';
import type { CatalogFile } from './catalog/records';
import type { FetchLike } from './sync/http';
import type { Slot } from '../shared/constants';
import * as meta from './competitive/service';
import type { MetaPeriod } from './competitive/beywatch';
import { APP_CONFIG } from '../shared/appConfig';
import { setCoreLanguage } from './i18n';

import { tc } from './i18n';

function semverCmp(a: string, b: string) {
  const pa = a.split(/[.-]/).map((x) => Number(x) || 0);
  const pb = b.split(/[.-]/).map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  return 0;
}

export interface AppPaths {
  dataDir: string;
  dbPath: string;
  defaultBackupDir: string;
  portable: boolean;
  seedPath?: string | null;
  metaSeedPath?: string | null;
}

export interface AppDeps {
  fetch: FetchLike;
  fetchBytes: (url: string) => Promise<{ mime: string; data: Uint8Array } | null>;
  progress?: (msg: string) => void;
  appVersion?: string;
}

export class VaultApp {
  db!: Db;
  readonly paths: AppPaths;
  readonly deps: AppDeps;
  startupInfo: { seed?: any; autoBackup?: any; autoSyncDue?: boolean; errors: string[] } = { errors: [] };

  constructor(paths: AppPaths, deps: AppDeps) {
    this.paths = paths;
    this.deps = deps;
    fs.mkdirSync(paths.dataDir, { recursive: true });
    this.open();
  }

  private open() {
    this.db = openDb(this.paths.dbPath);
    engine.ensureSources(this.db);
    setCoreLanguage(misc.getSettings(this.db).language);
  }

  close() {
    this.db?.close();
  }

  backupDir(): string {
    const s = misc.getSettings(this.db).backupDir;
    return s && s.trim() ? s : this.paths.defaultBackupDir;
  }

  backup(reason: string) {
    const keep = Number(misc.getSettings(this.db).backupKeep) || 20;
    const b = backup.createBackup(this.db, this.backupDir(), reason, keep);
    return b;
  }

  /** Tareas de arranque: semilla del catálogo, copia automática y comprobación de actualización programada. */
  startup() {
    const s = misc.getSettings(this.db);
    // 1) Semilla del catálogo (sólo añade/actualiza; nunca borra ni toca la colección).
    try {
      if (this.paths.seedPath && fs.existsSync(this.paths.seedPath)) {
        const seed = JSON.parse(fs.readFileSync(this.paths.seedPath, 'utf8')) as CatalogFile;
        const stamp = seed.generatedAt ?? 'seed';
        if (!s.seedImported || s.seedImported < stamp) {
          const hasData = Number(this.db.get<any>('SELECT COUNT(*) n FROM collection_packs')!.n) > 0;
          if (hasData) this.backup('antes de actualizar catalogo incluido');
          this.startupInfo.seed = engine.importSeed(this.db, seed);
          misc.setSetting(this.db, 'seedImported', stamp);
        }
      }
    } catch (e) {
      this.startupInfo.errors.push(`No se pudo cargar el catálogo incluido: ${(e as Error).message}`);
    }
    // 1b) Datos competitivos incluidos (sólo si aún no hay ninguno).
    try {
      if (this.paths.metaSeedPath && fs.existsSync(this.paths.metaSeedPath)) {
        meta.importMetaSeed(this.db, JSON.parse(fs.readFileSync(this.paths.metaSeedPath, 'utf8')));
      }
    } catch (e) {
      this.startupInfo.errors.push(`No se pudieron cargar los datos competitivos incluidos: ${(e as Error).message}`);
    }
    // 2) Copia automática.
    try {
      const mode = s.autoBackup;
      const last = s.lastAutoBackup ? new Date(s.lastAutoBackup).getTime() : 0;
      const hasData = Number(this.db.get<any>('SELECT COUNT(*) n FROM collection_packs')!.n) > 0;
      const due = mode === 'startup' || (mode === 'daily' && Date.now() - last > 20 * 3600e3) || (mode === 'weekly' && Date.now() - last > 6.5 * 86400e3);
      if (hasData && mode !== 'off' && due) {
        this.startupInfo.autoBackup = this.backup('automatica');
        misc.setSetting(this.db, 'lastAutoBackup', new Date().toISOString());
      }
    } catch (e) {
      this.startupInfo.errors.push(`No se pudo crear la copia automática: ${(e as Error).message}`);
    }
    // 3) ¿Toca actualizar el catálogo?
    const au = s.autoUpdate;
    const lastSync = s.lastCatalogSync ? new Date(s.lastCatalogSync).getTime() : 0;
    this.startupInfo.autoSyncDue =
      au === 'startup' || (au === 'weekly' && Date.now() - lastSync > 7 * 86400e3) || (au === 'monthly' && Date.now() - lastSync > 30 * 86400e3);
    return this.startupInfo;
  }

  /** Sustituye la base de datos actual por otra validada, con copia previa de seguridad. */
  private swapDatabase(newFile: string, reason: string) {
    const check = backup.inspectBackupFile(newFile);
    if (!check.ok) throw new VaultError('invalid_backup', tc("La copia no es válida: {0}", check.messages.join('; ')));
    const safety = this.backup('antes de restaurar');
    this.db.close();
    try {
      for (const ext of ['-wal', '-shm']) if (fs.existsSync(this.paths.dbPath + ext)) fs.rmSync(this.paths.dbPath + ext);
      fs.copyFileSync(newFile, this.paths.dbPath);
      this.open();
      const integ = this.db.integrityCheck();
      if (!integ.ok) throw new Error(integ.messages.join('; '));
    } catch (e) {
      // Vuelta atrás a la copia de seguridad recién creada
      try {
        this.db?.close();
      } catch {
        /* ignorado */
      }
      for (const ext of ['-wal', '-shm']) if (fs.existsSync(this.paths.dbPath + ext)) fs.rmSync(this.paths.dbPath + ext);
      fs.copyFileSync(safety.filePath, this.paths.dbPath);
      this.open();
      throw new VaultError('restore_failed', tc("No se pudo restaurar; se ha recuperado el estado anterior. Detalle: {0}", (e as Error).message));
    }
    logEvent(this.db, { action: 'backup_restored', summary: tc("{0}. Copia de seguridad previa: {1}", reason, path.basename(safety.filePath)) });
    return { safetyBackup: safety.filePath, counts: check.counts };
  }

  restoreBackup(file: string) {
    return this.swapDatabase(file, `Base de datos restaurada desde ${path.basename(file)}`);
  }

  importFullExport(file: string) {
    const tmp = path.join(this.paths.dataDir, `import-${Date.now()}.db`);
    try {
      backup.buildDbFromExport(fs.readFileSync(file, 'utf8'), tmp);
      return this.swapDatabase(tmp, `Datos importados desde ${path.basename(file)}`);
    } finally {
      for (const ext of ['', '-wal', '-shm']) if (fs.existsSync(tmp + ext)) fs.rmSync(tmp + ext);
    }
  }

  readCatalogFile(file: string): { file: CatalogFile | null; issues: { path: string; message: string }[] } {
    const text = fs.readFileSync(file, 'utf8');
    if (/\.csv$/i.test(file)) return csvToCatalog(text);
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      return { file: null, issues: [{ path: '$', message: 'El archivo no es un JSON válido' }] };
    }
    return validateCatalogFile(data);
  }
}

type Parts<T> = Partial<Record<Slot, T>>;

/** API pública. Cada función se publica por IPC con el nombre "grupo.metodo". */
export function createApi(app: VaultApp) {
  const db = () => app.db;
  const backupBefore = (reason: string) => () => {
    app.backup(reason);
  };
  return {
    // Sistema
    'app.info': () => ({
      version: app.deps.appVersion ?? '1.0.0',
      dataDir: app.paths.dataDir,
      dbPath: app.paths.dbPath,
      portable: app.paths.portable,
      backupDir: app.backupDir(),
      schemaVersion: MIGRATIONS.length,
      startup: app.startupInfo,
      dbSize: ['', '-wal'].reduce((n, ext) => n + (fs.existsSync(app.paths.dbPath + ext) ? fs.statSync(app.paths.dbPath + ext).size : 0), 0),
    }),
    'app.dashboard': () => misc.dashboard(db()),
    /** Comprueba en GitHub si hay una versión más reciente (sólo si el repositorio está configurado). */
    'app.checkUpdate': async () => {
      const repo = APP_CONFIG.githubRepo as string;
      const current = app.deps.appVersion ?? '1.0.0';
      if (!repo) return { enabled: false, current, latest: null as string | null, newer: false, url: null as string | null };
      const r = await app.deps.fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { 'User-Agent': 'BeybladeXVault', Accept: 'application/vnd.github+json' } });
      if (!r.ok) return { enabled: true, current, latest: null, newer: false, url: null };
      const j = JSON.parse(await r.text());
      const latest = String(j.tag_name ?? '').replace(/^v/i, '');
      return { enabled: true, current, latest, newer: !!latest && semverCmp(latest, current) > 0, url: String(j.html_url ?? `https://github.com/${repo}/releases/latest`) };
    },
    'app.statistics': () => misc.statistics(db()),
    'app.search': (q: string) => misc.globalSearch(db(), q),
    'settings.get': () => misc.getSettings(db()),
    'settings.set': (values: Record<string, string>) => {
      misc.setSettings(db(), values);
      if (values.language) setCoreLanguage(values.language);
    },

    // Catálogo
    'catalog.counts': () => catalog.catalogCounts(db()),
    'catalog.parts': (f?: catalog.PartFilter) => catalog.listParts(db(), f),
    'catalog.part': (id: number) => catalog.getPart(db(), id),
    'catalog.createPart': (input: catalog.PartInput) => catalog.createPart(db(), input),
    'catalog.updatePart': (id: number, input: Partial<catalog.PartInput> & { verification?: string }) => catalog.updatePart(db(), id, input),
    'catalog.deletePart': (id: number) => catalog.deletePart(db(), id),
    'catalog.beyblades': (f?: { search?: string; system?: string; partId?: number; limit?: number }) => catalog.listCatalogBeyblades(db(), f),
    'catalog.beyblade': (id: number) => catalog.getCatalogBeyblade(db(), id),
    'catalog.saveBeyblade': (input: catalog.CatalogBeybladeInput, id?: number) => catalog.saveCatalogBeyblade(db(), input, id),
    'catalog.products': (f?: catalog.ProductFilter) => catalog.listProducts(db(), f),
    'catalog.product': (id: number) => catalog.getProduct(db(), id),
    'catalog.saveProduct': (input: catalog.ProductInput, id?: number) => catalog.saveProduct(db(), input, id),
    'catalog.deleteProduct': (id: number) => catalog.deleteProduct(db(), id),
    'catalog.setVerification': (entity: 'part' | 'beyblade' | 'product', id: number, v: 'complete' | 'pending' | 'user') => catalog.setVerification(db(), entity, id, v),
    'catalog.sources': () => catalog.listSources(db()),
    'catalog.setSourceEnabled': (key: string, enabled: boolean) => catalog.setSourceEnabled(db(), key, enabled),
    'catalog.export': (file: string) => {
      fs.writeFileSync(file, JSON.stringify(exportCatalog(db()), null, 2), 'utf8');
      return { file };
    },
    'catalog.previewFile': (file: string) => {
      const r = app.readCatalogFile(file);
      return { ok: !!r.file, issues: r.issues, counts: r.file ? { parts: r.file.parts?.length ?? 0, beyblades: r.file.beyblades?.length ?? 0, products: r.file.products?.length ?? 0 } : null };
    },
    'catalog.importFile': (file: string, mode: 'review' | 'apply') => {
      const r = app.readCatalogFile(file);
      if (!r.file) throw new VaultError('invalid_file', tc("Archivo de catálogo no válido: {0}", r.issues.map((i) => `${i.path}: ${i.message}`).join('; ')));
      return { ...engine.importCatalog(db(), r.file, path.basename(file), mode, backupBefore('antes de importar catalogo')), issues: r.issues };
    },

    // Sincronización
    'sync.run': (trigger = 'manual') =>
      engine.runSync(db(), { trigger, fetch: app.deps.fetch, progress: app.deps.progress }),
    'sync.running': () => engine.isSyncRunning(),
    'sync.staging': (f?: { decision?: string; changeType?: string; entity?: string; search?: string; syncId?: number }) => engine.listStaging(db(), f),
    'sync.stagingCounts': () => engine.stagingCounts(db()),
    'sync.accept': (ids: number[]) => engine.acceptStaged(db(), ids, backupBefore('antes de actualizar catalogo')),
    'sync.acceptAll': (filter?: { changeType?: string; entity?: string }) => {
      const ids = engine.listStaging(db(), { ...filter }).map((s) => s.id);
      return engine.acceptStaged(db(), ids, backupBefore('antes de actualizar catalogo'));
    },
    'sync.reject': (ids: number[]) => engine.rejectStaged(db(), ids),
    'sync.history': () => engine.syncHistory(db()),
    'sync.downloadImages': (limit?: number) =>
      engine.downloadCatalogImages(db(), app.deps.fetchBytes, { limit, progress: app.deps.progress, delayMs: 150 }),

    // Colección
    'collection.registerPack': (input: collection.RegisterPackInput) => collection.registerPack(db(), input),
    'collection.packs': (f?: collection.PackFilter) => collection.listPacks(db(), f),
    'collection.pack': (id: number) => collection.getPack(db(), id),
    'collection.updatePack': (id: number, u: collection.PackUpdate) => collection.updatePack(db(), id, u),
    'collection.deletePack': (id: number, opts?: { deletePieces?: boolean }) => collection.deletePack(db(), id, opts),
    'collection.addBeybladeToPack': (packId: number, b: collection.RegisterBeybladeInput) => collection.addBeybladeToPack(db(), packId, b),
    'collection.beyblades': (f?: collection.BeybladeFilter) => collection.listBeyblades(db(), f),
    'collection.beyblade': (id: number) => collection.getBeyblade(db(), id),
    'collection.updateBeyblade': (id: number, u: { name?: string; notes?: string | null; favorite?: boolean; status?: 'active' | 'archived' }) => collection.updateBeyblade(db(), id, u),
    'collection.deleteBeyblade': (id: number, opts?: { deletePieces?: boolean }) => collection.deleteBeyblade(db(), id, opts),
    'collection.correctOriginal': (id: number, parts: Parts<{ partId: number; pieceId?: number | null }>, note: string) => collection.correctOriginal(db(), id, parts, note),
    'collection.series': () => collection.seriesList(db()),

    // Montajes
    'assembly.check': (beyId: number, target: Parts<number | null>) => assembly.checkConfiguration(db(), beyId, target),
    'assembly.apply': (beyId: number, target: Parts<number | null>, opts?: assembly.ApplyOptions) => assembly.applyConfiguration(db(), beyId, target, opts),
    'assembly.disassemble': (beyId: number) => assembly.disassemble(db(), beyId),
    'assembly.swap': (a: number, b: number, slot: Slot) => assembly.swapSlot(db(), a, b, slot),
    'assembly.previewRestore': (beyId: number) => assembly.previewRestore(db(), beyId),
    'assembly.restore': (beyId: number, opts?: assembly.RestoreOptions) => assembly.restoreOriginal(db(), beyId, opts),
    'assembly.compare': (beyId: number) => assembly.compareConfigs(db(), beyId),

    // Inventario
    'inventory.pieces': (f?: inventory.PieceFilter) => inventory.listPieces(db(), f),
    'inventory.piece': (id: number) => ({ piece: inventory.getPiece(db(), id), history: listHistory(db(), { pieceCode: inventory.getPiece(db(), id).code, limit: 100 }).items }),
    'inventory.addPieces': (input: inventory.NewPieceInput & { quantity?: number }) => inventory.addLoosePieces(db(), input),
    'inventory.updatePiece': (id: number, u: inventory.PieceUpdate) => inventory.updatePiece(db(), id, u),
    'inventory.setStatus': (id: number, status: 'owned' | 'damaged' | 'sold' | 'lost', note?: string) => inventory.setPieceStatus(db(), id, status, note),
    'inventory.deletePiece': (id: number) => inventory.deletePiece(db(), id),
    'inventory.availability': (family?: 'blade' | 'ratchet' | 'bit' | 'other') => inventory.availability(db(), family),

    // Builds
    'builds.list': (f?: { search?: string; strategy?: string; mode?: string; favorite?: boolean; partId?: number; sort?: 'name' | 'date' | 'winrate' }) => builds.listBuilds(db(), f),
    'builds.get': (id: number) => builds.getBuild(db(), id),
    'builds.create': (input: builds.BuildInput) => builds.createBuild(db(), input),
    'builds.update': (id: number, input: builds.BuildInput) => builds.updateBuild(db(), id, input),
    'builds.duplicate': (id: number) => builds.duplicateBuild(db(), id),
    'builds.delete': (id: number) => builds.deleteBuild(db(), id),
    'builds.setFavorite': (id: number, fav: boolean) => builds.setBuildFavorite(db(), id, fav),
    'builds.setMode': (id: number, mode: 'theoretical' | 'active') => builds.setBuildMode(db(), id, mode),
    'builds.addBattle': (id: number, r: { battleDate: string; result: 'win' | 'loss' | 'draw'; finishType?: string | null; opponent?: string | null; notes?: string | null }) => builds.addBattle(db(), id, r),
    'builds.deleteBattle': (battleId: number) => builds.deleteBattle(db(), battleId),
    'builds.assemble': (id: number, beyId: number, opts?: { allowTakeFromOther?: boolean; allowReserved?: boolean }) => builds.assembleBuild(db(), id, beyId, opts),
    'builds.shared': () => builds.sharedPartWarnings(db()),
    'builds.compare': (ids: number[]) => builds.compareBuilds(db(), ids),

    // Competitivo (torneos WBO vía BEYWATCH.GG)
    'meta.status': () => meta.metaStatus(db()),
    'meta.update': () => meta.updateMeta(db(), app.deps.fetch, app.deps.progress),
    'meta.running': () => meta.isMetaRunning(),
    'meta.combos': (f?: meta.ComboFilter) => meta.metaCombos(db(), f),
    'meta.blades': (period?: MetaPeriod) => meta.metaBlades(db(), period),
    'meta.tournaments': (f?: { search?: string; region?: string; limit?: number }) => meta.metaTournaments(db(), f),
    'meta.tournament': (id: string) => meta.metaTournament(db(), app.deps.fetch, id),
    'meta.createBuild': (period: MetaPeriod, key: string) => meta.buildFromCombo(db(), period, key),

    // Historial
    'history.list': (f?: HistoryFilter) => listHistory(db(), f),

    // Etiquetas
    'tags.list': () => misc.listTags(db()),
    'tags.set': (type: 'pack' | 'beyblade' | 'piece' | 'build', id: number, names: string[]) => misc.setEntityTags(db(), type, id, names),
    'tags.get': (type: string, id: number) => misc.getEntityTags(db(), type, id),

    // Imágenes
    'images.save': (img: { data: Uint8Array; mime: string; thumb?: Uint8Array | null; width?: number; height?: number; originalName?: string }) => misc.saveImage(db(), img),
    'images.attach': (owner: string, ownerId: number, imageId: number | null) => misc.attachImage(db(), owner, ownerId, imageId),

    // Copias de seguridad y datos
    'backup.create': (reason = 'manual') => {
      const b = app.backup(reason);
      logEvent(db(), { action: 'backup_created', summary: tc("Copia de seguridad creada: {0}", b.fileName) });
      return b;
    },
    'backup.list': () => backup.listBackups(db(), app.backupDir()),
    'backup.inspect': (file: string) => backup.inspectBackupFile(file),
    'backup.restore': (file: string) => app.restoreBackup(file),
    'backup.delete': (file: string) => backup.deleteBackup(db(), file),
    'backup.integrity': () => db().integrityCheck(),
    'data.exportJson': (file: string, includeImages: boolean) => backup.exportJson(db(), file, { includeImages }),
    'data.importJson': (file: string) => app.importFullExport(file),
    'data.exportCsv': (kind: string, file: string) => {
      fs.writeFileSync(file, backup.exportCsv(db(), kind), 'utf8');
      return { file };
    },
  };
}

export type VaultApi = ReturnType<typeof createApi>;
export type VaultMethod = keyof VaultApi;
