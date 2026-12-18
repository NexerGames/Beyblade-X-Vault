/**
 * Montajes: actual vs. original de fábrica, intercambio de piezas y restauración.
 *
 * Invariantes garantizados (además de las restricciones SQL):
 *  - Una pieza física sólo puede estar en una ranura de un Beyblade (UNIQUE piece_id).
 *  - La pieza debe ser del mismo tipo que la ranura.
 *  - Nunca se monta una pieza vendida o perdida.
 *  - Mover una pieza montada en otro Beyblade o reservada por una build exige confirmación explícita.
 *  - Todo ocurre en una transacción: o se aplica completo o no se aplica nada.
 */
import type { Db } from '../db';
import { VaultError, assert } from '../util';
import { KIND_LABEL, SLOTS, formatConfig, type Slot } from '../../shared/constants';
import { logEvent } from './history';
import { samePart } from '../sync/engine';

import { tc } from '../i18n';

export interface SlotPiece {
  slot: Slot;
  pieceId: number | null;
  code: string | null;
  partId: number;
  partName: string;
  abbreviation: string | null;
  kind: string;
  state?: string;
  imageId?: number | null;
  imageUrl?: string | null;
}

export function currentConfig(db: Db, beyId: number): SlotPiece[] {
  return db
    .all<any>(
      `SELECT cc.slot, pp.id piece_id, pp.code, p.id part_id, p.name part_name, p.abbreviation, p.kind, p.image_id, p.image_url
       FROM current_configurations cc JOIN physical_pieces pp ON pp.id = cc.piece_id JOIN catalog_parts p ON p.id = pp.part_id
       WHERE cc.beyblade_id = ?`,
      beyId,
    )
    .map((r) => ({ slot: r.slot, pieceId: r.piece_id, code: r.code, partId: r.part_id, partName: r.part_name, abbreviation: r.abbreviation, kind: r.kind, imageId: r.image_id, imageUrl: r.image_url }))
    .sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
}

export function latestOriginal(db: Db, beyId: number) {
  const cfg = db.get<any>('SELECT * FROM original_configurations WHERE beyblade_id = ? ORDER BY version DESC LIMIT 1', beyId);
  if (!cfg) return null;
  const components = db
    .all<any>(
      `SELECT oc.slot, oc.part_id, p.name part_name, p.abbreviation, p.kind, p.image_id, p.image_url, oc.piece_id, pp.code, pp.status
       FROM original_configuration_components oc JOIN catalog_parts p ON p.id = oc.part_id LEFT JOIN physical_pieces pp ON pp.id = oc.piece_id
       WHERE oc.config_id = ?`,
      cfg.id,
    )
    .map(
      (r): SlotPiece => ({
        slot: r.slot,
        pieceId: r.piece_id,
        code: r.code,
        partId: r.part_id,
        partName: r.part_name,
        abbreviation: r.abbreviation,
        kind: r.kind,
        state: r.status,
        imageId: r.image_id,
        imageUrl: r.image_url,
      }),
    )
    .sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
  return { id: cfg.id as number, version: cfg.version as number, note: cfg.note as string | null, createdAt: cfg.created_at as string, components };
}

export function originalVersions(db: Db, beyId: number) {
  return db.all<any>('SELECT id, version, note, created_at FROM original_configurations WHERE beyblade_id = ? ORDER BY version DESC', beyId);
}

export interface SlotComparison {
  slot: Slot;
  original: SlotPiece | null;
  current: SlotPiece | null;
  /** 'same' (misma unidad física), 'same_part' (misma pieza, otra unidad), 'different', 'missing' (vacía), 'added' (no estaba en el original). */
  status: 'same' | 'same_part' | 'different' | 'missing' | 'added';
}

export function compareConfigs(db: Db, beyId: number): { slots: SlotComparison[]; identical: boolean; hasOriginal: boolean } {
  const orig = latestOriginal(db, beyId);
  const cur = currentConfig(db, beyId);
  const slots: SlotComparison[] = [];
  for (const slot of SLOTS) {
    const o = orig?.components.find((c) => c.slot === slot) ?? null;
    const c = cur.find((x) => x.slot === slot) ?? null;
    if (!o && !c) continue;
    let status: SlotComparison['status'];
    if (o && !c) status = 'missing';
    else if (!o && c) status = 'added';
    else if (o!.pieceId && o!.pieceId === c!.pieceId) status = 'same';
    else if (samePart(db, o!.partId, c!.partId)) status = 'same_part';
    else status = 'different';
    slots.push({ slot, original: o, current: c, status });
  }
  return { slots, identical: slots.every((s) => s.status === 'same'), hasOriginal: !!orig };
}

function describe(cfg: SlotPiece[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of cfg) out[c.slot] = `${c.partName} [${c.code}]`;
  return out;
}

export function configText(cfg: SlotPiece[]): string {
  const m: Partial<Record<Slot, string>> = {};
  for (const c of cfg) m[c.slot] = c.partName;
  return formatConfig(m);
}

export interface ApplyOptions {
  /** Permite tomar piezas montadas en otros Beyblades (quedan con la ranura vacía). */
  allowTakeFromOther?: boolean;
  /** Permite usar piezas reservadas por builds. */
  allowReserved?: boolean;
  /** Build propietaria de las reservas que no cuentan como conflicto. */
  forBuildId?: number;
  action?: string;
  summaryPrefix?: string;
}

export interface Conflict {
  slot: Slot;
  pieceId: number;
  code: string;
  partName: string;
  type: 'mounted_elsewhere' | 'reserved';
  beybladeId?: number;
  beybladeName?: string;
  buildId?: number;
  buildName?: string;
}

/** Calcula los conflictos de un montaje sin aplicarlo. */
export function checkConfiguration(db: Db, beyId: number, target: Partial<Record<Slot, number | null>>, opts: ApplyOptions = {}): Conflict[] {
  const conflicts: Conflict[] = [];
  const seen = new Set<number>();
  for (const [slotKey, pieceId] of Object.entries(target)) {
    const slot = slotKey as Slot;
    assert(SLOTS.includes(slot), 'invalid_slot', tc("Ranura no válida: {0}", slot));
    if (!pieceId) continue;
    if (seen.has(pieceId)) throw new VaultError('duplicate_piece', tc("La misma pieza física no puede ocupar dos ranuras"));
    seen.add(pieceId);
    const piece = db.get<any>(
      `SELECT pp.id, pp.code, pp.status, p.kind, p.name FROM physical_pieces pp JOIN catalog_parts p ON p.id = pp.part_id WHERE pp.id = ?`,
      pieceId,
    );
    assert(piece, 'not_found', tc("Pieza física no encontrada"));
    if (piece.kind !== slot) {
      throw new VaultError('kind_mismatch', tc("{0} ({1}) es un {2} y no puede ir en la ranura {3}", piece.code, piece.name, KIND_LABEL[piece.kind as Slot], KIND_LABEL[slot]));
    }
    if (piece.status === 'sold' || piece.status === 'lost') {
      throw new VaultError('unavailable', tc("{0} ({1}) está marcada como {2}", piece.code, piece.name, piece.status === 'sold' ? tc("vendida") : tc("perdida")));
    }
    const mount = db.get<any>(
      `SELECT cc.beyblade_id, cc.slot, b.name FROM current_configurations cc JOIN collection_beyblades b ON b.id = cc.beyblade_id WHERE cc.piece_id = ?`,
      pieceId,
    );
    if (mount && mount.beyblade_id !== beyId && !opts.allowTakeFromOther) {
      conflicts.push({ slot, pieceId, code: piece.code, partName: piece.name, type: 'mounted_elsewhere', beybladeId: mount.beyblade_id, beybladeName: mount.name });
    }
    const res = db.get<any>(`SELECT rv.build_id, b.name FROM reservations rv JOIN builds b ON b.id = rv.build_id WHERE rv.piece_id = ?`, pieceId);
    if (res && res.build_id !== opts.forBuildId && !opts.allowReserved) {
      conflicts.push({ slot, pieceId, code: piece.code, partName: piece.name, type: 'reserved', buildId: res.build_id, buildName: res.name });
    }
  }
  return conflicts;
}

/**
 * Aplica un montaje (parcial): cada ranura indicada pasa a tener la pieza dada (o queda vacía con null).
 * Las ranuras no indicadas no cambian.
 */
export function applyConfiguration(db: Db, beyId: number, target: Partial<Record<Slot, number | null>>, opts: ApplyOptions = {}) {
  return db.tx(() => {
    const bey = db.get<any>('SELECT id, name, status FROM collection_beyblades WHERE id = ?', beyId);
    assert(bey, 'not_found', tc("Beyblade no encontrado"));
    const conflicts = checkConfiguration(db, beyId, target, opts);
    if (conflicts.length) {
      const msg = conflicts
        .map((c) => (c.type === 'mounted_elsewhere' ? `${c.code} (${c.partName}) está montada en ${c.beybladeName}` : `${c.code} (${c.partName}) está reservada por la build "${c.buildName}"`))
        .join('; ');
      throw new VaultError('conflict', tc("Hay piezas en uso: {0}.", msg), { conflicts });
    }

    const before = currentConfig(db, beyId);
    const transfers: { pieceId: number; code: string; partName: string; fromBeyId: number; fromBeyName: string; fromSlot: string }[] = [];

    // 1) Retirar las piezas destino de otros Beyblades.
    for (const [, pieceId] of Object.entries(target)) {
      if (!pieceId) continue;
      const mount = db.get<any>(
        `SELECT cc.beyblade_id, cc.slot, b.name, pp.code, p.name part_name FROM current_configurations cc
         JOIN collection_beyblades b ON b.id = cc.beyblade_id JOIN physical_pieces pp ON pp.id = cc.piece_id JOIN catalog_parts p ON p.id = pp.part_id
         WHERE cc.piece_id = ?`,
        pieceId,
      );
      if (mount && mount.beyblade_id !== beyId) {
        transfers.push({ pieceId, code: mount.code, partName: mount.part_name, fromBeyId: mount.beyblade_id, fromBeyName: mount.name, fromSlot: mount.slot });
      }
      db.run('DELETE FROM current_configurations WHERE piece_id = ?', pieceId);
    }
    // 2) Vaciar las ranuras afectadas del Beyblade destino.
    for (const slot of Object.keys(target)) db.run('DELETE FROM current_configurations WHERE beyblade_id = ? AND slot = ?', beyId, slot);
    // 3) Montar.
    for (const [slot, pieceId] of Object.entries(target)) {
      if (!pieceId) continue;
      db.run('INSERT INTO current_configurations(beyblade_id, slot, piece_id) VALUES (?,?,?)', beyId, slot, pieceId);
    }
    db.run(`UPDATE collection_beyblades SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, beyId);

    const after = currentConfig(db, beyId);
    const changed = SLOTS.filter((s) => before.find((b) => b.slot === s)?.pieceId !== after.find((a) => a.slot === s)?.pieceId);
    if (changed.length) {
      const changesTxt = changed
        .map((s) => {
          const b = before.find((x) => x.slot === s);
          const a = after.find((x) => x.slot === s);
          return `${KIND_LABEL[s]}: ${b ? `${b.partName} [${b.code}]` : 'vacío'} → ${a ? `${a.partName} [${a.code}]` : 'vacío'}`;
        })
        .join('; ');
      logEvent(db, {
        action: opts.action ?? 'assembly_changed',
        entityType: 'beyblade',
        entityId: beyId,
        beybladeId: beyId,
        beybladeName: bey.name,
        summary: `${opts.summaryPrefix ?? 'Montaje de ' + bey.name}: ${changesTxt}`,
        pieces: [...before, ...after].filter((p) => changed.includes(p.slot)).map((p) => ({ id: p.pieceId, code: p.code, name: p.partName })),
        before: describe(before),
        after: describe(after),
      });
    }
    for (const t of transfers) {
      const otherAfter = currentConfig(db, t.fromBeyId);
      logEvent(db, {
        action: 'piece_transferred',
        entityType: 'beyblade',
        entityId: t.fromBeyId,
        beybladeId: t.fromBeyId,
        beybladeName: t.fromBeyName,
        summary: tc("{0} ({1}) transferida de {2} a {3}", t.code, t.partName, t.fromBeyName, bey.name),
        pieces: [{ id: t.pieceId, code: t.code, name: t.partName }],
        before: { ...describe(otherAfter), [t.fromSlot]: `${t.partName} [${t.code}]` },
        after: describe(otherAfter),
      });
    }
    return { before, after, changed, transfers };
  });
}

/** Desmonta todas las piezas del Beyblade (quedan libres). */
export interface DisassembleRow {
  slot: Slot;
  pieceId: number;
  code: string | null;
  partName: string;
  imageId: number | null;
  imageUrl: string | null;
  /**
   * A dónde va la pieza al desmontar:
   * 'home' vuelve a su Beyblade de fábrica · 'own' es de este Beyblade (queda suelta junto a él) ·
   * 'occupied' su Beyblade de fábrica ya tiene otra pieza en esa ranura · 'loose' no viene de ningún Beyblade.
   */
  dest: 'home' | 'own' | 'occupied' | 'loose';
  homeId: number | null;
  homeName: string | null;
  homeSlot: Slot | null;
  /** Pieza que ocupa la ranura de su Beyblade de fábrica (dest = 'occupied'). */
  occupiedBy: string | null;
  /** Pack/set del que salió la pieza y ubicación que le hayas puesto en el inventario. */
  packName: string | null;
  location: string | null;
}

/** Beyblade de fábrica de una unidad física (según la versión más reciente de su montaje original). */
function factoryHome(db: Db, pieceId: number): { id: number; name: string; slot: Slot } | null {
  const r = db.get<any>(
    `SELECT oc.beyblade_id, b.name, occ.slot FROM original_configuration_components occ
     JOIN original_configurations oc ON oc.id = occ.config_id
     JOIN collection_beyblades b ON b.id = oc.beyblade_id
     WHERE occ.piece_id = ? AND b.status = 'active'
       AND oc.version = (SELECT MAX(version) FROM original_configurations x WHERE x.beyblade_id = oc.beyblade_id)
     ORDER BY oc.id DESC LIMIT 1`,
    pieceId,
  );
  return r ? { id: r.beyblade_id, name: r.name, slot: r.slot } : null;
}

/** Qué pasará con cada pieza al desmontar el Beyblade (a dónde vuelve). */
export function previewDisassemble(db: Db, beyId: number): DisassembleRow[] {
  return currentConfig(db, beyId).map((c) => {
    const home = factoryHome(db, c.pieceId!);
    const extra = db.get<any>('SELECT cp.name pack_name, pp.location FROM physical_pieces pp LEFT JOIN collection_packs cp ON cp.id = pp.origin_pack_id WHERE pp.id = ?', c.pieceId);
    const base = {
      packName: (extra?.pack_name as string | null) ?? null,
      location: (extra?.location as string | null) ?? null, slot: c.slot, pieceId: c.pieceId!, code: c.code, partName: c.partName, imageId: c.imageId ?? null, imageUrl: c.imageUrl ?? null, homeId: home?.id ?? null, homeName: home?.name ?? null, homeSlot: home?.slot ?? null, occupiedBy: null as string | null };
    if (!home) return { ...base, dest: 'loose' as const };
    if (home.id === beyId) return { ...base, dest: 'own' as const };
    const occ = currentConfig(db, home.id).find((x) => x.slot === home.slot);
    if (occ) return { ...base, dest: 'occupied' as const, occupiedBy: occ.partName };
    return { ...base, dest: 'home' as const };
  });
}

/**
 * Desmonta el Beyblade. Con returnHome, cada pieza prestada vuelve a la ranura vacía de su Beyblade de fábrica;
 * el resto queda libre en el inventario.
 */
export function disassemble(db: Db, beyId: number, opts: { returnHome?: boolean } = {}) {
  return db.tx(() => {
    const rows = previewDisassemble(db, beyId);
    const target: Partial<Record<Slot, null>> = {};
    for (const r of rows) target[r.slot] = null;
    const result = applyConfiguration(db, beyId, target, { summaryPrefix: 'Beyblade desmontado' });
    const returned: DisassembleRow[] = [];
    if (opts.returnHome) {
      for (const r of rows.filter((x) => x.dest === 'home')) {
        applyConfiguration(db, r.homeId!, { [r.homeSlot!]: r.pieceId }, { summaryPrefix: tc("Pieza devuelta a su Beyblade de fábrica") });
        returned.push(r);
      }
    }
    return { ...result, returned };
  });
}

/** Intercambia la pieza de una ranura entre dos Beyblades. */
export function swapSlot(db: Db, beyA: number, beyB: number, slot: Slot) {
  assert(beyA !== beyB, 'invalid', tc("Selecciona dos Beyblades distintos"));
  return db.tx(() => {
    const pa = currentConfig(db, beyA).find((c) => c.slot === slot)?.pieceId ?? null;
    const pb = currentConfig(db, beyB).find((c) => c.slot === slot)?.pieceId ?? null;
    assert(pa || pb, 'invalid', tc("Ninguno de los dos Beyblades tiene pieza en esa ranura"));
    applyConfiguration(db, beyA, { [slot]: pb }, { allowTakeFromOther: true, allowReserved: true, summaryPrefix: 'Intercambio de piezas' });
    applyConfiguration(db, beyB, { [slot]: pa }, { allowTakeFromOther: true, allowReserved: true, summaryPrefix: 'Intercambio de piezas' });
    return { ok: true };
  });
}

export interface RestoreSlotPreview {
  slot: Slot;
  partId: number;
  partName: string;
  originalPieceId: number | null;
  originalCode: string | null;
  status: 'in_place' | 'free' | 'damaged' | 'mounted_elsewhere' | 'reserved' | 'unavailable' | 'no_piece';
  beybladeName?: string;
  buildName?: string;
  substitute?: { id: number; code: string } | null;
  /** Si la pieza original está montada en otro Beyblade: la pieza de fábrica de ese otro Beyblade que volverá a su ranura (si está libre). */
  refill?: RefillPreview | null;
}

export interface RefillPreview {
  beybladeId: number;
  beybladeName: string;
  slot: Slot;
  pieceId: number;
  code: string;
  partName: string;
}

export function previewRestore(db: Db, beyId: number) {
  const orig = latestOriginal(db, beyId);
  if (!orig) throw new VaultError('no_original', tc("Este Beyblade no tiene un montaje original registrado"));
  const cur = currentConfig(db, beyId);
  const origSlotSet = new Set(orig.components.map((c) => c.slot));
  // Piezas que este Beyblade soltará al restaurarse (quedarán libres).
  const willFree = new Set(cur.filter((c) => !origSlotSet.has(c.slot) || orig.components.find((o) => o.slot === c.slot)?.pieceId !== c.pieceId).map((c) => c.pieceId));
  const refillUsed = new Set<number>();
  /** Pieza de fábrica del otro Beyblade para la ranura que se le quedará vacía, sólo si está libre. */
  const findRefill = (otherId: number, otherName: string, slot: Slot): RefillPreview | null => {
    const other = latestOriginal(db, otherId);
    const comp = other?.components.find((c) => c.slot === slot);
    if (!comp?.pieceId || refillUsed.has(comp.pieceId)) return null;
    const p = db.get<any>('SELECT pp.id, pp.code, pp.status, p.name FROM physical_pieces pp JOIN catalog_parts p ON p.id = pp.part_id WHERE pp.id = ?', comp.pieceId);
    if (!p || (p.status !== 'owned' && p.status !== 'damaged')) return null;
    if (db.get('SELECT 1 FROM reservations WHERE piece_id = ?', p.id)) return null;
    const m = db.get<any>('SELECT beyblade_id FROM current_configurations WHERE piece_id = ?', p.id);
    if (m && !(m.beyblade_id === beyId && willFree.has(p.id))) return null;
    refillUsed.add(p.id);
    return { beybladeId: otherId, beybladeName: otherName, slot, pieceId: p.id, code: p.code, partName: p.name };
  };
  const slots: RestoreSlotPreview[] = [];
  for (const o of orig.components) {
    const base = { slot: o.slot, partId: o.partId, partName: o.partName, originalPieceId: o.pieceId, originalCode: o.code };
    const findSubstitute = () => {
      const s = db.get<any>(
        `SELECT pp.id, pp.code FROM physical_pieces pp
         WHERE (pp.part_id = ? OR pp.part_id IN (SELECT p2.id FROM part_merges m JOIN catalog_parts p1 ON p1.uid = m.from_uid JOIN catalog_parts p2 ON p2.uid = m.to_uid WHERE p1.id = ?))
           AND pp.status = 'owned'
           AND NOT EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = pp.id)
           AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.piece_id = pp.id)
         ORDER BY pp.id LIMIT 1`,
        o.partId,
        o.partId,
      );
      return s ? { id: s.id, code: s.code } : null;
    };
    if (!o.pieceId) {
      slots.push({ ...base, status: 'no_piece', substitute: findSubstitute() });
      continue;
    }
    const piece = db.get<any>('SELECT status FROM physical_pieces WHERE id = ?', o.pieceId);
    const mount = db.get<any>('SELECT cc.beyblade_id, cc.slot, b.name FROM current_configurations cc JOIN collection_beyblades b ON b.id = cc.beyblade_id WHERE cc.piece_id = ?', o.pieceId);
    const res = db.get<any>('SELECT b.name FROM reservations rv JOIN builds b ON b.id = rv.build_id WHERE rv.piece_id = ?', o.pieceId);
    if (!piece || piece.status === 'sold' || piece.status === 'lost') slots.push({ ...base, status: 'unavailable', substitute: findSubstitute() });
    else if (mount && mount.beyblade_id === beyId && cur.find((c) => c.slot === o.slot)?.pieceId === o.pieceId) slots.push({ ...base, status: 'in_place' });
    else if (mount && mount.beyblade_id !== beyId) slots.push({ ...base, status: 'mounted_elsewhere', beybladeName: mount.name, buildName: res?.name, refill: findRefill(mount.beyblade_id, mount.name, mount.slot) });
    else if (res) slots.push({ ...base, status: 'reserved', buildName: res.name });
    else slots.push({ ...base, status: piece.status === 'damaged' ? 'damaged' : 'free' });
  }
  const origSlots = new Set(orig.components.map((c) => c.slot));
  const toUnmount = cur.filter((c) => !origSlots.has(c.slot) || (orig.components.find((o) => o.slot === c.slot)?.pieceId !== c.pieceId));
  const alreadyOriginal = slots.every((s) => s.status === 'in_place') && cur.every((c) => origSlots.has(c.slot));
  const blocked = slots.filter((s) => (s.status === 'unavailable' || s.status === 'no_piece') && !s.substitute);
  return {
    original: orig,
    slots,
    toUnmount,
    alreadyOriginal,
    needsTakeFromOthers: slots.some((s) => s.status === 'mounted_elsewhere'),
    needsReserved: slots.some((s) => s.status === 'reserved' || (s.status === 'mounted_elsewhere' && s.buildName)),
    needsSubstitutes: slots.some((s) => (s.status === 'unavailable' || s.status === 'no_piece') && s.substitute),
    blockedSlots: blocked.map((b) => b.slot),
  };
}

export interface RestoreOptions {
  takeFromOthers?: boolean;
  allowReserved?: boolean;
  useSubstitutes?: boolean;
  allowPartial?: boolean;
}

export function restoreOriginal(db: Db, beyId: number, opts: RestoreOptions = {}) {
  return db.tx(() => {
    const pv = previewRestore(db, beyId);
    if (pv.alreadyOriginal) return { changed: [] as Slot[], alreadyOriginal: true, refilled: [] as RefillPreview[] };
    if (pv.needsTakeFromOthers && !opts.takeFromOthers) {
      const list = pv.slots.filter((s) => s.status === 'mounted_elsewhere').map((s) => `${s.originalCode} (${s.partName}) en ${s.beybladeName}`);
      throw new VaultError('needs_confirmation', tc("Algunas piezas originales están montadas en otros Beyblades: {0}.", list.join(', ')), pv);
    }
    if (pv.needsReserved && !opts.allowReserved) {
      const list = pv.slots.filter((s) => s.buildName).map((s) => `${s.originalCode} (build "${s.buildName}")`);
      throw new VaultError('needs_confirmation', tc("Algunas piezas originales están reservadas por builds: {0}.", list.join(', ')), pv);
    }
    const target: Partial<Record<Slot, number | null>> = {};
    const missing: string[] = [];
    for (const s of pv.slots) {
      if (s.status === 'unavailable' || s.status === 'no_piece') {
        if (opts.useSubstitutes && s.substitute) target[s.slot] = s.substitute.id;
        else if (opts.allowPartial) target[s.slot] = null;
        else missing.push(`${s.partName}${s.originalCode ? ' [' + s.originalCode + ']' : ''}`);
      } else target[s.slot] = s.originalPieceId!;
    }
    if (missing.length) {
      throw new VaultError('missing_pieces', tc("No están disponibles estas piezas originales: {0}.", missing.join(', ')), pv);
    }
    const origSlots = new Set(pv.original.components.map((c) => c.slot));
    for (const c of currentConfig(db, beyId)) if (!origSlots.has(c.slot)) target[c.slot] = null;
    const res = applyConfiguration(db, beyId, target, {
      allowTakeFromOther: !!opts.takeFromOthers,
      allowReserved: !!opts.allowReserved,
      action: 'factory_restored',
      summaryPrefix: 'Restauración del montaje original de fábrica',
    });
    // Los Beyblades a los que se les ha quitado una pieza recuperan su propia pieza de fábrica, si está libre.
    const refilled: RefillPreview[] = [];
    for (const s of pv.slots) {
      const r = s.refill;
      if (!r) continue;
      if (currentConfig(db, r.beybladeId).some((c) => c.slot === r.slot)) continue;
      if (db.get('SELECT 1 FROM current_configurations WHERE piece_id = ?', r.pieceId)) continue;
      applyConfiguration(db, r.beybladeId, { [r.slot]: r.pieceId }, { summaryPrefix: 'Pieza de fábrica devuelta' });
      refilled.push(r);
    }
    return { changed: res.changed, alreadyOriginal: false, refilled };
  });
}
