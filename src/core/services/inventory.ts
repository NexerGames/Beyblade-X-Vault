import type { Db } from '../db';
import { nowIso } from '../db';
import { VaultError, assert, cleanStr } from '../util';
import { familySql, KIND_LABEL, type PartKind, type PieceState, type PieceStatus } from '../../shared/constants';
import { logEvent } from './history';
import { normLike } from './catalog';

import { tc } from '../i18n';

export function piecePrefix(kind: PartKind, name: string, abbreviation?: string | null): string {
  const clean = (s: string) => s.normalize('NFKD').replace(/[^A-Za-z0-9 ]/g, ' ');
  const initials = (s: string) => {
    const words = clean(s)
      .replace(/([a-z])([A-Z])/g, '$1 $2')
      .split(/\s+/)
      .filter(Boolean);
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return words.map((w) => w[0]).join('').toUpperCase().slice(0, 4);
  };
  const compact = (s: string) => clean(s).replace(/\s+/g, '').toUpperCase();
  switch (kind) {
    case 'blade':
      return initials(name) || 'BL';
    case 'ratchet':
      return 'R' + compact(name).slice(0, 6);
    case 'bit':
      return 'BIT-' + (abbreviation ? compact(abbreviation) : initials(name)).slice(0, 5);
    case 'lock_chip':
      return 'LC-' + compact(name).slice(0, 5);
    case 'main_blade':
      return 'MB-' + compact(name).slice(0, 5);
    case 'assist_blade':
      return 'AB-' + (abbreviation ? compact(abbreviation) : compact(name).slice(0, 5));
    case 'over_blade':
      return 'OB-' + compact(name).slice(0, 5);
    case 'metal_blade':
      return 'MT-' + compact(name).slice(0, 5);
    case 'ratchet_blade':
      return 'RB-' + (initials(name) || 'X');
    case 'ratchet_bit':
      return 'RBIT-' + (abbreviation ? compact(abbreviation) : compact(name).slice(0, 4));
    default:
      return 'X-' + compact(name).slice(0, 5);
  }
}

export function nextPieceCode(db: Db, prefix: string): string {
  const rows = db.all<{ code: string }>(`SELECT code FROM physical_pieces WHERE code LIKE ?`, `${prefix}-%`);
  let max = 0;
  for (const r of rows) {
    const rest = r.code.slice(prefix.length + 1);
    if (/^\d+$/.test(rest)) max = Math.max(max, Number(rest));
  }
  return `${prefix}-${String(max + 1).padStart(3, '0')}`;
}

export interface NewPieceInput {
  partId: number;
  brandId: number;
  color?: string | null;
  originPackId?: number | null;
  originBeybladeId?: number | null;
  acquiredDate?: string | null;
  location?: string | null;
  notes?: string | null;
  status?: PieceStatus;
}

/** Crea una unidad física con identificador único. No registra historial (lo hace el llamador). */
export function createPieceRow(db: Db, input: NewPieceInput): { id: number; code: string } {
  const part = db.get<any>('SELECT id, kind, name, abbreviation FROM catalog_parts WHERE id = ?', input.partId);
  assert(part, 'not_found', tc("La pieza del catálogo no existe"));
  const code = nextPieceCode(db, piecePrefix(part.kind, part.name, part.abbreviation));
  const id = db.insert(
    `INSERT INTO physical_pieces(code, part_id, brand_id, color, origin_pack_id, origin_beyblade_id, acquired_date, location, notes, status)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    code,
    input.partId,
    input.brandId || 3,
    cleanStr(input.color),
    input.originPackId ?? null,
    input.originBeybladeId ?? null,
    cleanStr(input.acquiredDate),
    cleanStr(input.location),
    cleanStr(input.notes),
    input.status ?? 'owned',
  );
  return { id, code };
}

export const STATE_SQL = `CASE
  WHEN pp.status IN ('sold','lost') THEN pp.status
  WHEN cc.piece_id IS NOT NULL THEN 'mounted'
  WHEN rv.piece_id IS NOT NULL THEN 'reserved'
  WHEN pp.status = 'damaged' THEN 'damaged'
  ELSE 'free' END`;

export const PIECE_SELECT = `
SELECT pp.*, ${STATE_SQL} AS state,
  p.name AS part_name, p.kind, p.abbreviation, p.image_url AS part_image_url, p.image_id AS part_image_id, p.system,
  cc.beyblade_id AS mounted_beyblade_id, cc.slot AS mounted_slot, mb.name AS mounted_beyblade_name,
  rv.build_id AS reserved_build_id, rb.name AS reserved_build_name,
  op.name AS origin_pack_name, ob.name AS origin_beyblade_name
FROM physical_pieces pp
JOIN catalog_parts p ON p.id = pp.part_id
LEFT JOIN current_configurations cc ON cc.piece_id = pp.id
LEFT JOIN collection_beyblades mb ON mb.id = cc.beyblade_id
LEFT JOIN reservations rv ON rv.piece_id = pp.id
LEFT JOIN builds rb ON rb.id = rv.build_id
LEFT JOIN collection_packs op ON op.id = pp.origin_pack_id
LEFT JOIN collection_beyblades ob ON ob.id = pp.origin_beyblade_id`;

export interface Piece {
  id: number;
  code: string;
  partId: number;
  partName: string;
  kind: PartKind;
  abbreviation: string | null;
  system: string | null;
  brandId: number;
  color: string | null;
  status: PieceStatus;
  state: PieceState;
  location: string | null;
  notes: string | null;
  acquiredDate: string | null;
  imageId: number | null;
  partImageId: number | null;
  partImageUrl: string | null;
  originPackId: number | null;
  originPackName: string | null;
  originBeybladeId: number | null;
  originBeybladeName: string | null;
  mountedBeybladeId: number | null;
  mountedBeybladeName: string | null;
  mountedSlot: string | null;
  reservedBuildId: number | null;
  reservedBuildName: string | null;
  createdAt: string;
}

export function mapPiece(r: any): Piece {
  return {
    id: r.id,
    code: r.code,
    partId: r.part_id,
    partName: r.part_name,
    kind: r.kind,
    abbreviation: r.abbreviation,
    system: r.system,
    brandId: r.brand_id,
    color: r.color,
    status: r.status,
    state: r.state,
    location: r.location,
    notes: r.notes,
    acquiredDate: r.acquired_date,
    imageId: r.image_id,
    partImageId: r.part_image_id,
    partImageUrl: r.part_image_url,
    originPackId: r.origin_pack_id,
    originPackName: r.origin_pack_name,
    originBeybladeId: r.origin_beyblade_id,
    originBeybladeName: r.origin_beyblade_name,
    mountedBeybladeId: r.mounted_beyblade_id,
    mountedBeybladeName: r.mounted_beyblade_name,
    mountedSlot: r.mounted_slot,
    reservedBuildId: r.reserved_build_id,
    reservedBuildName: r.reserved_build_name,
    createdAt: r.created_at,
  };
}

export interface PieceFilter {
  family?: 'blade' | 'ratchet' | 'bit' | 'other';
  kind?: PartKind;
  partId?: number;
  state?: PieceState | 'available';
  search?: string;
  packId?: number;
  brandId?: number;
  includeGone?: boolean;
  sort?: 'code' | 'name' | 'date' | 'state';
}

export function listPieces(db: Db, f: PieceFilter = {}): Piece[] {
  const where: string[] = [];
  const params: any[] = [];
  if (f.family) where.push(familySql(f.family));
  if (f.kind) {
    where.push('p.kind = ?');
    params.push(f.kind);
  }
  if (f.partId) {
    where.push('pp.part_id = ?');
    params.push(f.partId);
  }
  if (f.packId) {
    where.push('pp.origin_pack_id = ?');
    params.push(f.packId);
  }
  if (f.brandId) {
    where.push('pp.brand_id = ?');
    params.push(f.brandId);
  }
  if (f.search) {
    const n = normLike(f.search);
    where.push(`(vnorm(p.name) LIKE ? OR vnorm(pp.code) LIKE ? OR lower(p.abbreviation) = lower(?) OR vnorm(p.aliases) LIKE ? OR vnorm(pp.color) LIKE ? OR vnorm(p.western_name) LIKE ?)`);
    params.push(n, n, f.search.trim(), n, n, n);
  }
  const sql = `${PIECE_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  let rows = db.all<any>(sql, ...params).map(mapPiece);
  if (f.state === 'available') rows = rows.filter((r) => r.state === 'free' || r.state === 'damaged');
  else if (f.state) rows = rows.filter((r) => r.state === f.state);
  else if (!f.includeGone) rows = rows.filter((r) => r.state !== 'sold' && r.state !== 'lost');
  const order: Record<string, number> = { free: 0, damaged: 1, reserved: 2, mounted: 3, sold: 4, lost: 5 };
  switch (f.sort ?? 'name') {
    case 'code':
      rows.sort((a, b) => a.code.localeCompare(b.code));
      break;
    case 'date':
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      break;
    case 'state':
      rows.sort((a, b) => order[a.state] - order[b.state] || a.code.localeCompare(b.code));
      break;
    default:
      rows.sort((a, b) => a.partName.localeCompare(b.partName) || a.code.localeCompare(b.code, undefined, { numeric: true }));
  }
  return rows;
}

export function getPiece(db: Db, id: number): Piece {
  const r = db.get<any>(`${PIECE_SELECT} WHERE pp.id = ?`, id);
  assert(r, 'not_found', tc("Pieza física no encontrada"));
  return mapPiece(r);
}

export function pieceSnapshot(db: Db, id: number) {
  const p = getPiece(db, id);
  return { id: p.id, code: p.code, name: p.partName, kind: p.kind };
}

export function addLoosePieces(db: Db, input: NewPieceInput & { quantity?: number }): { id: number; code: string }[] {
  const qty = Math.max(1, Math.min(50, input.quantity ?? 1));
  return db.tx(() => {
    const out: { id: number; code: string }[] = [];
    for (let i = 0; i < qty; i++) out.push(createPieceRow(db, input));
    const part = db.get<any>('SELECT name, kind FROM catalog_parts WHERE id = ?', input.partId)!;
    logEvent(db, {
      action: 'piece_added',
      entityType: 'piece',
      entityId: out[0].id,
      summary: `${qty === 1 ? 'Pieza añadida' : qty + ' piezas añadidas'}: ${part.name} (${KIND_LABEL[part.kind as PartKind]}) — ${out.map((o) => o.code).join(', ')}`,
      pieces: out.map((o) => ({ id: o.id, code: o.code, name: part.name })),
    });
    return out;
  });
}

export interface PieceUpdate {
  color?: string | null;
  location?: string | null;
  notes?: string | null;
  acquiredDate?: string | null;
  brandId?: number;
  partId?: number;
}

export function updatePiece(db: Db, id: number, u: PieceUpdate): void {
  const before = getPiece(db, id);
  db.tx(() => {
    if (u.partId && u.partId !== before.partId) {
      const newPart = db.get<any>('SELECT kind, name FROM catalog_parts WHERE id = ?', u.partId);
      assert(newPart, 'not_found', tc("Pieza de catálogo no encontrada"));
      if (newPart.kind !== before.kind) throw new VaultError('kind_mismatch', tc("Sólo puedes cambiar la identificación a otra pieza del mismo tipo"));
      if (before.state === 'mounted' || before.state === 'reserved') throw new VaultError('in_use', tc("Desmonta o libera la pieza antes de cambiar su identificación"));
    }
    db.run(
      `UPDATE physical_pieces SET color=?, location=?, notes=?, acquired_date=?, brand_id=?, part_id=?, updated_at=? WHERE id=?`,
      u.color !== undefined ? cleanStr(u.color) : before.color,
      u.location !== undefined ? cleanStr(u.location) : before.location,
      u.notes !== undefined ? cleanStr(u.notes) : before.notes,
      u.acquiredDate !== undefined ? cleanStr(u.acquiredDate) : before.acquiredDate,
      u.brandId ?? before.brandId,
      u.partId ?? before.partId,
      nowIso(),
      id,
    );
    const after = getPiece(db, id);
    logEvent(db, {
      action: 'piece_updated',
      entityType: 'piece',
      entityId: id,
      summary: tc("Pieza {0} modificada", before.code),
      pieces: [{ id, code: before.code, name: after.partName }],
      before: { color: before.color, location: before.location, notes: before.notes, part: before.partName },
      after: { color: after.color, location: after.location, notes: after.notes, part: after.partName },
    });
  });
}

/**
 * Cambia el estado de propiedad. Si la pieza se vende o se pierde se desmonta y se liberan sus reservas
 * (el resto del inventario no cambia: la pieza sigue existiendo en la base de datos con su historial).
 */
export function setPieceStatus(db: Db, id: number, status: PieceStatus, note?: string): void {
  const before = getPiece(db, id);
  db.tx(() => {
    const changes: string[] = [];
    if (status === 'sold' || status === 'lost') {
      const mount = db.get<any>('SELECT cc.beyblade_id, cc.slot, b.name FROM current_configurations cc JOIN collection_beyblades b ON b.id = cc.beyblade_id WHERE cc.piece_id = ?', id);
      if (mount) {
        db.run('DELETE FROM current_configurations WHERE piece_id = ?', id);
        changes.push(`desmontada de ${mount.name}`);
        logEvent(db, {
          action: 'assembly_changed',
          entityType: 'beyblade',
          entityId: mount.beyblade_id,
          beybladeId: mount.beyblade_id,
          beybladeName: mount.name,
          summary: tc("{0} ({1}) retirada de {2} por estar {3}", before.code, before.partName, mount.name, status === 'sold' ? tc("vendida") : tc("perdida")),
          pieces: [{ id, code: before.code, name: before.partName }],
          before: { [mount.slot]: `${before.partName} [${before.code}]` },
          after: { [mount.slot]: null },
        });
      }
      const res = db.get<any>('SELECT rv.build_id, b.name FROM reservations rv JOIN builds b ON b.id = rv.build_id WHERE rv.piece_id = ?', id);
      if (res) {
        db.run('DELETE FROM reservations WHERE piece_id = ?', id);
        db.run('UPDATE build_components SET piece_id = NULL WHERE piece_id = ?', id);
        changes.push(`reserva liberada de la build ${res.name}`);
      }
    }
    db.run('UPDATE physical_pieces SET status = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?', status, cleanStr(note), nowIso(), id);
    const label: Record<PieceStatus, string> = { owned: 'en buen estado', damaged: 'dañada', sold: 'vendida', lost: 'perdida' };
    logEvent(db, {
      action: 'piece_status',
      entityType: 'piece',
      entityId: id,
      summary: tc("{0} ({1}) marcada como {2}{3}", before.code, before.partName, label[status], changes.length ? ' — ' + changes.join(', ') : ''),
      pieces: [{ id, code: before.code, name: before.partName }],
      before: { status: before.status },
      after: { status },
    });
  });
}

/** Elimina una pieza registrada por error. Si forma parte de un montaje original, se impide. */
export function deletePiece(db: Db, id: number): void {
  const p = getPiece(db, id);
  if (db.get('SELECT 1 FROM original_configuration_components WHERE piece_id = ?', id)) {
    throw new VaultError('in_original', tc("{0} forma parte de un montaje original de fábrica y no se puede eliminar. Márcala como vendida o perdida.", p.code));
  }
  if (p.state === 'mounted') throw new VaultError('in_use', tc("{0} está montada en {1}. Desmóntala primero.", p.code, p.mountedBeybladeName));
  db.tx(() => {
    db.run('DELETE FROM reservations WHERE piece_id = ?', id);
    db.run('UPDATE build_components SET piece_id = NULL WHERE piece_id = ?', id);
    db.run('DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?', 'piece', id);
    db.run('DELETE FROM physical_pieces WHERE id = ?', id);
    logEvent(db, { action: 'piece_deleted', entityType: 'piece', entityId: id, summary: tc("Pieza {0} ({1}) eliminada del inventario", p.code, p.partName), pieces: [{ id, code: p.code, name: p.partName }] });
  });
}

/** Vista de disponibilidad agrupada por pieza de catálogo. */
export function availability(db: Db, family?: 'blade' | 'ratchet' | 'bit' | 'other') {
  const rows = listPieces(db, { family, includeGone: true });
  const map = new Map<number, any>();
  for (const r of rows) {
    let g = map.get(r.partId);
    if (!g) {
      g = { partId: r.partId, name: r.partName, kind: r.kind, abbreviation: r.abbreviation, imageId: r.partImageId, imageUrl: r.partImageUrl, total: 0, free: 0, mounted: 0, reserved: 0, damaged: 0, gone: 0, pieces: [] as any[] };
      map.set(r.partId, g);
    }
    if (r.state === 'sold' || r.state === 'lost') g.gone++;
    else {
      g.total++;
      g[r.state]++;
    }
    g.pieces.push({ id: r.id, code: r.code, state: r.state, mountedBeybladeName: r.mountedBeybladeName, reservedBuildName: r.reservedBuildName });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
