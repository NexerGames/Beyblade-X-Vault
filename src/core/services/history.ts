import type { Db } from '../db';
import { toJson, parseJson } from '../util';

export interface HistoryInput {
  action: string;
  summary: string;
  entityType?: string;
  entityId?: number | null;
  beybladeId?: number | null;
  beybladeName?: string | null;
  pieces?: unknown;
  before?: unknown;
  after?: unknown;
}

export interface HistoryEvent {
  id: number;
  createdAt: string;
  action: string;
  entityType: string | null;
  entityId: number | null;
  beybladeId: number | null;
  beybladeName: string | null;
  summary: string;
  pieces: any;
  before: any;
  after: any;
}

export function logEvent(db: Db, e: HistoryInput): number {
  return db.insert(
    `INSERT INTO history_events(action, entity_type, entity_id, beyblade_id, beyblade_name, summary, pieces_json, before_json, after_json)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    e.action,
    e.entityType ?? null,
    e.entityId ?? null,
    e.beybladeId ?? null,
    e.beybladeName ?? null,
    e.summary,
    toJson(e.pieces),
    toJson(e.before),
    toJson(e.after),
  );
}

export interface HistoryFilter {
  beybladeId?: number;
  pieceCode?: string;
  action?: string;
  search?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export function listHistory(db: Db, f: HistoryFilter = {}): { total: number; items: HistoryEvent[] } {
  const where: string[] = [];
  const params: any[] = [];
  if (f.beybladeId) {
    where.push('beyblade_id = ?');
    params.push(f.beybladeId);
  }
  if (f.action) {
    where.push('action = ?');
    params.push(f.action);
  }
  if (f.pieceCode) {
    where.push('pieces_json LIKE ?');
    params.push(`%"${f.pieceCode}"%`);
  }
  if (f.search) {
    where.push('(summary LIKE ? OR beyblade_name LIKE ? OR pieces_json LIKE ?)');
    const s = `%${f.search}%`;
    params.push(s, s, s);
  }
  if (f.from) {
    where.push('created_at >= ?');
    params.push(f.from);
  }
  if (f.to) {
    where.push('created_at <= ?');
    params.push(f.to + 'T23:59:59.999Z');
  }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.get<{ n: number }>(`SELECT COUNT(*) n FROM history_events ${w}`, ...params)!.n;
  const rows = db.all<any>(
    `SELECT * FROM history_events ${w} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    ...params,
    f.limit ?? 200,
    f.offset ?? 0,
  );
  return { total: Number(total), items: rows.map(mapEvent) };
}

export function mapEvent(r: any): HistoryEvent {
  return {
    id: r.id,
    createdAt: r.created_at,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    beybladeId: r.beyblade_id,
    beybladeName: r.beyblade_name,
    summary: r.summary,
    pieces: parseJson(r.pieces_json, null),
    before: parseJson(r.before_json, null),
    after: parseJson(r.after_json, null),
  };
}
