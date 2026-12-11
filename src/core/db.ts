import { DatabaseSync, type StatementSync } from 'node:sqlite';
import { MIGRATIONS } from './schema';
import { searchNorm } from './util';

export type SqlValue = string | number | bigint | null | Uint8Array;
export type SqlParam = SqlValue | boolean | undefined;

function norm(params: SqlParam[]): SqlValue[] {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

/**
 * Envoltorio síncrono sobre node:sqlite.
 * - Claves foráneas activadas, WAL, caché de sentencias.
 * - tx() admite anidamiento mediante SAVEPOINT.
 */
export class Db {
  readonly raw: DatabaseSync;
  readonly path: string;
  private cache = new Map<string, StatementSync>();
  private depth = 0;

  constructor(path: string) {
    this.path = path;
    this.raw = new DatabaseSync(path);
    this.raw.exec('PRAGMA foreign_keys = ON');
    if (path !== ':memory:') {
      this.raw.exec('PRAGMA journal_mode = WAL');
      this.raw.exec('PRAGMA synchronous = NORMAL');
    }
    this.raw.exec('PRAGMA busy_timeout = 5000');
    // Normalización para búsquedas: "Wizard Rod" == "WizardRod", "9-60" == "960"...
    this.raw.function('vnorm', { deterministic: true }, (v: unknown) => searchNorm(v == null ? null : String(v)));
  }

  private stmt(sql: string): StatementSync {
    let s = this.cache.get(sql);
    if (!s) {
      s = this.raw.prepare(sql);
      this.cache.set(sql, s);
    }
    return s;
  }

  all<T = Record<string, any>>(sql: string, ...params: SqlParam[]): T[] {
    return this.stmt(sql).all(...norm(params)) as T[];
  }

  get<T = Record<string, any>>(sql: string, ...params: SqlParam[]): T | undefined {
    return this.stmt(sql).get(...norm(params)) as T | undefined;
  }

  run(sql: string, ...params: SqlParam[]): { changes: number; lastInsertRowid: number } {
    const r = this.stmt(sql).run(...norm(params));
    return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) };
  }

  /** Inserta y devuelve el id. */
  insert(sql: string, ...params: SqlParam[]): number {
    return this.run(sql, ...params).lastInsertRowid;
  }

  exec(sql: string): void {
    this.raw.exec(sql);
  }

  tx<T>(fn: () => T): T {
    const sp = `sp_${this.depth}`;
    if (this.depth === 0) this.raw.exec('BEGIN IMMEDIATE');
    else this.raw.exec(`SAVEPOINT ${sp}`);
    this.depth++;
    try {
      const out = fn();
      this.depth--;
      if (this.depth === 0) this.raw.exec('COMMIT');
      else this.raw.exec(`RELEASE ${sp}`);
      return out;
    } catch (e) {
      this.depth--;
      if (this.depth === 0) this.raw.exec('ROLLBACK');
      else {
        this.raw.exec(`ROLLBACK TO ${sp}`);
        this.raw.exec(`RELEASE ${sp}`);
      }
      throw e;
    }
  }

  get inTransaction(): boolean {
    return this.depth > 0;
  }

  schemaVersion(): number {
    return Number((this.get<any>('PRAGMA user_version') ?? {}).user_version ?? 0);
  }

  migrate(): void {
    const current = Number((this.get<any>('PRAGMA user_version') ?? {}).user_version ?? 0);
    for (let i = current; i < MIGRATIONS.length; i++) {
      this.raw.exec('BEGIN IMMEDIATE');
      try {
        this.raw.exec(MIGRATIONS[i]);
        this.raw.exec(`PRAGMA user_version = ${i + 1}`);
        this.raw.exec('COMMIT');
      } catch (e) {
        this.raw.exec('ROLLBACK');
        throw new Error(`Error aplicando la migración ${i + 1}: ${(e as Error).message}`);
      }
    }
  }

  integrityCheck(): { ok: boolean; messages: string[] } {
    const rows = this.all<any>('PRAGMA integrity_check');
    const messages = rows.map((r) => String(Object.values(r)[0]));
    const fk = this.all<any>('PRAGMA foreign_key_check');
    for (const f of fk) messages.push(`Referencia inválida en ${f.table} (fila ${f.rowid}) hacia ${f.parent}`);
    const ok = messages.length === 1 && messages[0] === 'ok' && fk.length === 0;
    return { ok, messages };
  }

  checkpoint(): void {
    try {
      this.raw.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    } catch {
      /* ignorado */
    }
  }

  close(): void {
    this.cache.clear();
    try {
      this.checkpoint();
    } finally {
      this.raw.close();
    }
  }
}

export function openDb(path: string): Db {
  const db = new Db(path);
  db.migrate();
  return db;
}

export const nowIso = () => new Date().toISOString();
