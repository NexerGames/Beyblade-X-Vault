/** Copias de seguridad, comprobación de integridad, exportación e importación. */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Db } from '../db';
import { openDb } from '../db';
import { MIGRATIONS } from '../schema';
import { VaultError, slugify, timestampForFile } from '../util';
import { logEvent } from './history';
import { listPieces } from './inventory';
import { listBeyblades, listPacks } from './collection';
import { listBuilds } from './builds';
import { listHistory } from './history';
import { listProducts } from './catalog';
import { BRAND_NAME, KIND_LABEL, PACK_STATUS_LABEL, PIECE_STATE_LABEL, PRODUCT_TYPE_LABEL, STRATEGY_LABEL } from '../../shared/constants';

import { tc } from '../i18n';

export const BACKUP_PREFIX = 'beyblade-x-vault_';

export interface BackupInfo {
  id: number | null;
  filePath: string;
  fileName: string;
  createdAt: string;
  reason: string;
  byteSize: number;
  integrity: string | null;
  exists: boolean;
}

function sqlQuote(s: string) {
  return `'${s.replace(/'/g, "''")}'`;
}

export function createBackup(db: Db, dir: string, reason: string, keep = 20): BackupInfo {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${BACKUP_PREFIX}${timestampForFile()}_${slugify(reason).slice(0, 30) || 'copia'}.db`);
  if (fs.existsSync(file)) fs.rmSync(file);
  db.checkpoint();
  db.exec(`VACUUM INTO ${sqlQuote(file)}`);
  const check = inspectBackupFile(file);
  if (!check.ok) {
    throw new VaultError('backup_failed', tc("La copia se creó pero no supera la comprobación de integridad: {0}", check.messages.join('; ')));
  }
  const size = fs.statSync(file).size;
  const createdAt = new Date().toISOString();
  const id = db.insert('INSERT INTO backups(file_path, created_at, reason, byte_size, integrity) VALUES (?,?,?,?,?)', file, createdAt, reason, size, 'ok');
  pruneBackups(db, dir, keep);
  return { id, filePath: file, fileName: path.basename(file), createdAt, reason, byteSize: size, integrity: 'ok', exists: true };
}

/** Conserva las N copias automáticas más recientes; las manuales nunca se borran. */
export function pruneBackups(db: Db, dir: string, keep: number) {
  if (!keep || keep < 3) keep = 3;
  const autos = db.all<any>(`SELECT * FROM backups WHERE reason <> 'manual' ORDER BY created_at DESC`).filter((b) => path.dirname(b.file_path) === path.resolve(dir));
  for (const b of autos.slice(keep)) {
    try {
      if (fs.existsSync(b.file_path)) fs.rmSync(b.file_path);
    } catch {
      continue;
    }
    db.run('DELETE FROM backups WHERE id = ?', b.id);
  }
}

export function listBackups(db: Db, dir: string): BackupInfo[] {
  const rows = db.all<any>('SELECT * FROM backups ORDER BY created_at DESC');
  const out: BackupInfo[] = rows.map((r) => {
    const exists = fs.existsSync(r.file_path);
    return {
      id: r.id,
      filePath: r.file_path,
      fileName: path.basename(r.file_path),
      createdAt: r.created_at,
      reason: r.reason,
      byteSize: exists ? fs.statSync(r.file_path).size : r.byte_size,
      integrity: r.integrity,
      exists,
    };
  });
  try {
    if (fs.existsSync(dir)) {
      const known = new Set(out.map((o) => path.resolve(o.filePath).toLowerCase()));
      for (const f of fs.readdirSync(dir)) {
        if (!f.endsWith('.db') || !f.startsWith(BACKUP_PREFIX)) continue;
        const full = path.resolve(dir, f);
        if (known.has(full.toLowerCase())) continue;
        const st = fs.statSync(full);
        out.push({ id: null, filePath: full, fileName: f, createdAt: st.mtime.toISOString(), reason: 'encontrada en la carpeta', byteSize: st.size, integrity: null, exists: true });
      }
    }
  } catch {
    /* carpeta inaccesible */
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function deleteBackup(db: Db, filePath: string) {
  if (fs.existsSync(filePath)) fs.rmSync(filePath);
  db.run('DELETE FROM backups WHERE file_path = ?', filePath);
}

/** Abre un fichero de copia en sólo lectura y comprueba que es válido y compatible. */
export function inspectBackupFile(file: string) {
  if (!fs.existsSync(file)) return { ok: false, messages: ['El archivo no existe'], counts: null as any, schemaVersion: 0 };
  let ro: DatabaseSync | null = null;
  try {
    ro = new DatabaseSync(file, { readOnly: true });
    const ver = Number((ro.prepare('PRAGMA user_version').get() as any).user_version ?? 0);
    const integ = (ro.prepare('PRAGMA integrity_check').all() as any[]).map((r) => String(Object.values(r)[0]));
    const messages: string[] = [];
    if (!(integ.length === 1 && integ[0] === 'ok')) messages.push(...integ);
    if (ver < 1) messages.push('El archivo no es una base de datos de Beyblade X Vault');
    if (ver > MIGRATIONS.length) messages.push('La copia procede de una versión más reciente de la aplicación');
    const tables = new Set((ro.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all() as any[]).map((r) => r.name));
    for (const t of ['collection_packs', 'physical_pieces', 'original_configurations', 'current_configurations', 'builds']) {
      if (!tables.has(t)) messages.push(`Falta la tabla ${t}`);
    }
    let counts = null as any;
    if (!messages.length) {
      const c = (sql: string) => Number((ro!.prepare(sql).get() as any).n);
      counts = {
        packs: c('SELECT COUNT(*) n FROM collection_packs'),
        beyblades: c('SELECT COUNT(*) n FROM collection_beyblades'),
        pieces: c('SELECT COUNT(*) n FROM physical_pieces'),
        builds: c('SELECT COUNT(*) n FROM builds'),
        catalogProducts: c('SELECT COUNT(*) n FROM catalog_products'),
      };
    }
    return { ok: messages.length === 0, messages, counts, schemaVersion: ver };
  } catch (e) {
    return { ok: false, messages: [`No se pudo abrir: ${(e as Error).message}`], counts: null as any, schemaVersion: 0 };
  } finally {
    ro?.close();
  }
}

// ------------------------------------------------------------------ Exportación JSON completa

const EXPORT_TABLES = [
  'brands',
  'settings',
  'catalog_sources',
  'images',
  'catalog_parts',
  'catalog_beyblades',
  'catalog_beyblade_parts',
  'catalog_products',
  'product_components',
  'collection_packs',
  'collection_beyblades',
  'physical_pieces',
  'original_configurations',
  'original_configuration_components',
  'current_configurations',
  'builds',
  'build_components',
  'reservations',
  'battle_results',
  'tags',
  'entity_tags',
  'history_events',
  'backups',
  'catalog_sync_history',
  'catalog_sync_staging',
  'catalog_rejections',
  'product_prices',
  'wishlist',
];

export const EXPORT_FORMAT = 'beyblade-x-vault-export';

export function exportJson(db: Db, file: string, opts: { includeImages?: boolean } = {}) {
  const tables: Record<string, any[]> = {};
  for (const t of EXPORT_TABLES) {
    let rows = db.all<any>(`SELECT * FROM ${t}`);
    if (t === 'images') {
      rows = opts.includeImages
        ? rows.map((r) => ({ ...r, data: Buffer.from(r.data).toString('base64'), thumb: r.thumb ? Buffer.from(r.thumb).toString('base64') : null }))
        : [];
    }
    tables[t] = rows.map((r) => ({ ...r }));
  }
  if (!opts.includeImages) {
    // Sin imágenes: las referencias se anulan para mantener la coherencia.
    for (const t of ['catalog_parts', 'catalog_beyblades', 'catalog_products', 'collection_packs', 'collection_beyblades', 'physical_pieces', 'builds']) {
      tables[t] = tables[t].map((r) => ({ ...r, image_id: null }));
    }
  }
  const payload = {
    format: EXPORT_FORMAT,
    version: 1,
    schemaVersion: MIGRATIONS.length,
    exportedAt: new Date().toISOString(),
    includesImages: !!opts.includeImages,
    tables,
  };
  fs.writeFileSync(file, JSON.stringify(payload, (_k, v) => (typeof v === 'bigint' ? Number(v) : v)), 'utf8');
  return { file, bytes: fs.statSync(file).size };
}

/** Construye una base de datos nueva a partir de una exportación JSON completa. */
export function buildDbFromExport(jsonText: string, target: string) {
  let data: any;
  try {
    data = JSON.parse(jsonText);
  } catch {
    throw new VaultError('invalid_file', tc("El archivo no es un JSON válido"));
  }
  if (data?.format !== EXPORT_FORMAT || !data.tables) throw new VaultError('invalid_file', tc("El archivo no es una exportación completa de Beyblade X Vault"));
  if (Number(data.schemaVersion) > MIGRATIONS.length) throw new VaultError('invalid_file', tc("La exportación procede de una versión más reciente de la aplicación"));
  if (fs.existsSync(target)) fs.rmSync(target);
  const db = openDb(target);
  try {
    db.exec('PRAGMA foreign_keys = OFF');
    db.tx(() => {
      db.run('DELETE FROM brands');
      for (const t of EXPORT_TABLES) {
        const rows: any[] = data.tables[t] ?? [];
        if (!rows.length) continue;
        const cols = db.all<any>(`PRAGMA table_info(${t})`).map((c) => c.name);
        for (const r of rows) {
          const keys = Object.keys(r).filter((k) => cols.includes(k));
          const vals = keys.map((k) => {
            const v = r[k];
            if (t === 'images' && (k === 'data' || k === 'thumb') && typeof v === 'string') return new Uint8Array(Buffer.from(v, 'base64'));
            return v;
          });
          db.run(`INSERT OR REPLACE INTO ${t}(${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`, ...vals);
        }
      }
    });
    db.exec('PRAGMA foreign_keys = ON');
    const check = db.integrityCheck();
    if (!check.ok) throw new VaultError('invalid_file', tc("La exportación contiene datos incoherentes: {0}", check.messages.slice(0, 5).join('; ')));
  } finally {
    db.close();
  }
}

// ------------------------------------------------------------------ CSV

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  // BOM + punto y coma: se abre directamente en Excel con configuración regional española.
  return '﻿' + [headers, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
}

const money = (c: number | null | undefined) => (c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));

export function exportCsv(db: Db, kind: string): string {
  switch (kind) {
    case 'beyblades':
      return toCsv(
        ['ID', 'Nombre', 'Marca', 'Pack', 'Código', 'Montaje actual', '¿Original?', 'Fecha de compra', 'Favorito'],
        listBeyblades(db).map((b) => [b.id, b.name, BRAND_NAME[b.brandId], b.packName, b.productCode, b.currentText, b.isOriginal ? 'Sí' : 'No', b.purchaseDate, b.favorite ? 'Sí' : 'No']),
      );
    case 'pieces':
      return toCsv(
        ['Código', 'Pieza', 'Tipo', 'Marca', 'Color', 'Estado', 'Montada en', 'Reservada por', 'Pack de origen', 'Fecha de adquisición', 'Ubicación', 'Notas'],
        listPieces(db, { includeGone: true }).map((p) => [
          p.code,
          p.partName,
          KIND_LABEL[p.kind],
          BRAND_NAME[p.brandId],
          p.color,
          PIECE_STATE_LABEL[p.state],
          p.mountedBeybladeName,
          p.reservedBuildName,
          p.originPackName,
          p.acquiredDate,
          p.location,
          p.notes,
        ]),
      );
    case 'packs':
      return toCsv(
        ['ID', 'Nombre', 'Marca', 'Código', 'Referencia', 'Tipo', 'Serie', 'Fecha de compra', 'Precio', 'Moneda', 'Tienda', 'Región', 'Estado', 'Valor estimado', 'Beyblades', 'Piezas', 'Notas'],
        listPacks(db).map((p) => [
          p.id,
          p.name,
          BRAND_NAME[p.brandId],
          p.productCode,
          p.reference,
          PRODUCT_TYPE_LABEL[p.productType as keyof typeof PRODUCT_TYPE_LABEL] ?? p.productType,
          p.series,
          p.purchaseDate,
          money(p.priceCents),
          p.currency,
          p.store,
          p.region,
          PACK_STATUS_LABEL[p.status as keyof typeof PACK_STATUS_LABEL] ?? p.status,
          money(p.estimatedValueCents),
          p.beybladeCount,
          p.pieceCount,
          p.notes,
        ]),
      );
    case 'builds':
      return toCsv(
        ['ID', 'Nombre', 'Configuración', 'Estrategia', 'Modo', 'Favorita', 'Victorias', 'Derrotas', 'Empates', 'Descripción'],
        listBuilds(db).map((b) => [
          b.id,
          b.name,
          b.configText,
          STRATEGY_LABEL[b.strategy as keyof typeof STRATEGY_LABEL] ?? b.strategy,
          b.mode === 'active' ? 'Activa' : 'Teórica',
          b.favorite ? 'Sí' : 'No',
          b.record.wins,
          b.record.losses,
          b.record.draws,
          b.description,
        ]),
      );
    case 'history':
      return toCsv(
        ['Fecha', 'Acción', 'Beyblade', 'Resumen', 'Antes', 'Después'],
        listHistory(db, { limit: 100000 }).items.map((h) => [h.createdAt, h.action, h.beybladeName, h.summary, h.before ? JSON.stringify(h.before) : '', h.after ? JSON.stringify(h.after) : '']),
      );
    case 'catalog':
      return toCsv(
        ['Marca', 'Código', 'Nombre', 'Tipo', 'Lanzamiento', 'Precio', 'Verificación', 'Fuente'],
        listProducts(db).map((p) => [BRAND_NAME[p.brandId], p.productCode, p.name, p.productType, p.releaseDate, p.priceText, p.verification, p.sourceName]),
      );
    default:
      throw new VaultError('invalid', tc("Tipo de exportación desconocido: {0}", kind));
  }
}

export function logBackupEvent(db: Db, summary: string, action = 'backup_created') {
  logEvent(db, { action, summary });
}
