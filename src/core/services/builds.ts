/**
 * Build Lab.
 *  - Build teórica: sólo referencia piezas del catálogo. No bloquea nada del inventario.
 *  - Build activa: cada ranura apunta a una unidad física concreta y la reserva (tabla reservations,
 *    UNIQUE(piece_id): dos builds activas nunca pueden reservar la misma unidad).
 */
import type { Db } from '../db';
import { nowIso } from '../db';
import { VaultError, assert, cleanStr, parseJson } from '../util';
import { KIND_LABEL, SLOTS, STRATEGIES, formatConfig, type Slot } from '../../shared/constants';
import { logEvent } from './history';
import { applyConfiguration } from './assembly';
import { checkPartKind, normLike } from './catalog';

import { tc } from '../i18n';

export interface BuildInput {
  name: string;
  description?: string | null;
  notes?: string | null;
  strategy?: string;
  mode?: 'theoretical' | 'active';
  favorite?: boolean;
  imageId?: number | null;
  components: Partial<Record<Slot, { partId: number; pieceId?: number | null }>>;
}

export interface BuildComponent {
  slot: Slot;
  partId: number;
  partName: string;
  abbreviation: string | null;
  kind: string;
  stats: Record<string, number> | null;
  partType: string | null;
  imageId: number | null;
  imageUrl: string | null;
  pieceId: number | null;
  pieceCode: string | null;
  ownedCount: number;
  freeCount: number;
  /** Estado de la unidad reservada (build activa). */
  pieceState: string | null;
  mountedIn: string | null;
}

function components(db: Db, buildId: number): BuildComponent[] {
  return db
    .all<any>(
      `SELECT bc.slot, bc.part_id, p.name, p.abbreviation, p.kind, p.stats_json, p.part_type, p.image_id, p.image_url, bc.piece_id, pp.code,
        (SELECT COUNT(*) FROM physical_pieces x WHERE x.part_id = p.id AND x.status IN ('owned','damaged')) owned,
        (SELECT COUNT(*) FROM physical_pieces x WHERE x.part_id = p.id AND x.status IN ('owned','damaged')
           AND NOT EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = x.id)
           AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.piece_id = x.id)) free,
        mb.name mounted_in
       FROM build_components bc JOIN catalog_parts p ON p.id = bc.part_id
       LEFT JOIN physical_pieces pp ON pp.id = bc.piece_id
       LEFT JOIN current_configurations cc ON cc.piece_id = bc.piece_id
       LEFT JOIN collection_beyblades mb ON mb.id = cc.beyblade_id
       WHERE bc.build_id = ?`,
      buildId,
    )
    .map((r) => ({
      slot: r.slot,
      partId: r.part_id,
      partName: r.name,
      abbreviation: r.abbreviation,
      kind: r.kind,
      stats: parseJson(r.stats_json, null),
      partType: r.part_type,
      imageId: r.image_id,
      imageUrl: r.image_url,
      pieceId: r.piece_id,
      pieceCode: r.code,
      ownedCount: Number(r.owned),
      freeCount: Number(r.free),
      pieceState: r.piece_id ? (r.mounted_in ? 'mounted' : 'reserved') : null,
      mountedIn: r.mounted_in,
    }))
    .sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
}

function mapBuild(db: Db, r: any) {
  const comps = components(db, r.id);
  const results = db.get<any>(
    `SELECT SUM(result='win') w, SUM(result='loss') l, SUM(result='draw') d FROM battle_results WHERE build_id = ?`,
    r.id,
  );
  const wins = Number(results?.w ?? 0);
  const losses = Number(results?.l ?? 0);
  const draws = Number(results?.d ?? 0);
  const total = wins + losses + draws;
  return {
    id: r.id as number,
    name: r.name as string,
    description: r.description as string | null,
    notes: r.notes as string | null,
    strategy: r.strategy as string,
    mode: r.mode as 'theoretical' | 'active',
    favorite: !!r.favorite,
    imageId: r.image_id as number | null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    components: comps,
    configText: formatConfig(Object.fromEntries(comps.map((c) => [c.slot, c.partName]))),
    /** ¿Tengo físicamente todas las piezas? */
    buildable: comps.every((c) => c.ownedCount > 0),
    missingParts: comps.filter((c) => c.ownedCount === 0).map((c) => c.partName),
    record: { wins, losses, draws, total, winRate: total ? wins / total : null },
    tags: db.all<any>(`SELECT t.id, t.name, t.color FROM entity_tags et JOIN tags t ON t.id = et.tag_id WHERE et.entity_type = 'build' AND et.entity_id = ?`, r.id),
  };
}
export type Build = ReturnType<typeof mapBuild>;

export function listBuilds(db: Db, f: { search?: string; strategy?: string; mode?: string; favorite?: boolean; partId?: number; sort?: 'name' | 'date' | 'winrate' } = {}): Build[] {
  const where: string[] = [];
  const params: any[] = [];
  if (f.strategy) where.push('b.strategy = ?'), params.push(f.strategy);
  if (f.mode) where.push('b.mode = ?'), params.push(f.mode);
  if (f.favorite) where.push('b.favorite = 1');
  if (f.partId) where.push('EXISTS (SELECT 1 FROM build_components bc WHERE bc.build_id = b.id AND bc.part_id = ?)'), params.push(f.partId);
  if (f.search) {
    const n = normLike(f.search);
    where.push(`(vnorm(b.name) LIKE ? OR vnorm(b.description) LIKE ? OR EXISTS (SELECT 1 FROM build_components bc JOIN catalog_parts p ON p.id = bc.part_id WHERE bc.build_id = b.id AND (vnorm(p.name) LIKE ? OR lower(p.abbreviation) = lower(?))))`);
    params.push(n, n, n, f.search.trim());
  }
  const order = f.sort === 'name' ? 'b.name COLLATE NOCASE' : 'b.favorite DESC, b.updated_at DESC';
  let out = db.all<any>(`SELECT b.* FROM builds b ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order}`, ...params).map((r) => mapBuild(db, r));
  if (f.sort === 'winrate') out = out.sort((a, b) => (b.record.winRate ?? -1) - (a.record.winRate ?? -1));
  return out;
}

export function getBuild(db: Db, id: number) {
  const r = db.get<any>('SELECT * FROM builds WHERE id = ?', id);
  assert(r, 'not_found', tc("Build no encontrada"));
  const battles = db.all<any>('SELECT * FROM battle_results WHERE build_id = ? ORDER BY battle_date DESC, id DESC', id).map((b) => ({
    id: b.id as number,
    battleDate: b.battle_date as string,
    result: b.result as string,
    finishType: b.finish_type as string | null,
    opponent: b.opponent as string | null,
    notes: b.notes as string | null,
  }));
  return { ...mapBuild(db, r), battles };
}

/** Elige automáticamente una unidad libre de la pieza indicada para una build activa. */
function pickFreePiece(db: Db, partId: number, exclude: Set<number>): number | null {
  const rows = db.all<any>(
    `SELECT pp.id FROM physical_pieces pp WHERE pp.part_id = ? AND pp.status = 'owned'
       AND NOT EXISTS (SELECT 1 FROM reservations r WHERE r.piece_id = pp.id)
     ORDER BY EXISTS (SELECT 1 FROM current_configurations c WHERE c.piece_id = pp.id), pp.id`,
    partId,
  );
  for (const r of rows) if (!exclude.has(r.id)) return r.id;
  return null;
}

function writeComponents(db: Db, buildId: number, mode: string, comps: BuildInput['components']) {
  db.run('DELETE FROM reservations WHERE build_id = ?', buildId);
  db.run('DELETE FROM build_components WHERE build_id = ?', buildId);
  const used = new Set<number>();
  for (const [slotKey, c] of Object.entries(comps)) {
    if (!c || !c.partId) continue;
    const slot = slotKey as Slot;
    assert(SLOTS.includes(slot), 'invalid_slot', tc("Ranura no válida: {0}", slot));
    checkPartKind(db, c.partId, slot);
    let pieceId: number | null = null;
    if (mode === 'active') {
      pieceId = c.pieceId ?? pickFreePiece(db, c.partId, used);
      const partName = db.get<any>('SELECT name FROM catalog_parts WHERE id = ?', c.partId)!.name;
      if (!pieceId) throw new VaultError('no_piece', tc("No tienes ninguna unidad disponible de {0} ({1}) para reservar. Guarda la build como teórica.", partName, KIND_LABEL[slot]));
      const pp = db.get<any>('SELECT part_id, status, code FROM physical_pieces WHERE id = ?', pieceId);
      assert(pp && pp.part_id === c.partId, 'invalid', tc("La unidad seleccionada no corresponde a la pieza"));
      if (pp.status === 'sold' || pp.status === 'lost') throw new VaultError('unavailable', tc("{0} no está disponible ({1})", pp.code, pp.status === 'sold' ? tc("vendida") : tc("perdida")));
      const res = db.get<any>('SELECT b.name FROM reservations r JOIN builds b ON b.id = r.build_id WHERE r.piece_id = ?', pieceId);
      if (res) throw new VaultError('reserved', tc("{0} ya está reservada por la build \"{1}\"", pp.code, res.name));
      if (used.has(pieceId)) throw new VaultError('duplicate_piece', tc("La misma unidad no puede usarse en dos ranuras"));
      used.add(pieceId);
      db.run('INSERT INTO reservations(piece_id, build_id) VALUES (?,?)', pieceId, buildId);
    }
    db.run('INSERT INTO build_components(build_id, slot, part_id, piece_id) VALUES (?,?,?,?)', buildId, slot, c.partId, pieceId);
  }
}

function validate(input: BuildInput) {
  const name = cleanStr(input.name);
  assert(name, 'invalid', tc("La build necesita un nombre"));
  assert(Object.values(input.components).some((c) => c && c.partId), 'invalid', tc("Selecciona al menos una pieza"));
  if (input.strategy) assert((STRATEGIES as readonly string[]).includes(input.strategy), 'invalid', tc("Estrategia no válida"));
  return name;
}

export function createBuild(db: Db, input: BuildInput): number {
  const name = validate(input);
  return db.tx(() => {
    const id = db.insert(
      'INSERT INTO builds(name, description, notes, strategy, mode, favorite, image_id) VALUES (?,?,?,?,?,?,?)',
      name,
      cleanStr(input.description),
      cleanStr(input.notes),
      input.strategy ?? 'balance',
      input.mode ?? 'theoretical',
      input.favorite ? 1 : 0,
      input.imageId ?? null,
    );
    writeComponents(db, id, input.mode ?? 'theoretical', input.components);
    const b = getBuild(db, id);
    logEvent(db, {
      action: 'build_created',
      entityType: 'build',
      entityId: id,
      summary: tc("Build creada: {0} ({1}){2}", name, b.configText, b.mode === 'active' ? tc(" — activa, piezas reservadas: ") + b.components.map((c) => c.pieceCode).join(', ') : tc(" — teórica")),
      pieces: b.components.filter((c) => c.pieceId).map((c) => ({ id: c.pieceId, code: c.pieceCode, name: c.partName })),
      after: Object.fromEntries(b.components.map((c) => [c.slot, c.partName + (c.pieceCode ? ` [${c.pieceCode}]` : '')])),
    });
    return id;
  });
}

export function updateBuild(db: Db, id: number, input: BuildInput) {
  const name = validate(input);
  return db.tx(() => {
    const before = getBuild(db, id);
    db.run(
      'UPDATE builds SET name=?, description=?, notes=?, strategy=?, mode=?, favorite=?, image_id=COALESCE(?, image_id), updated_at=? WHERE id=?',
      name,
      cleanStr(input.description),
      cleanStr(input.notes),
      input.strategy ?? before.strategy,
      input.mode ?? before.mode,
      input.favorite !== undefined ? (input.favorite ? 1 : 0) : before.favorite ? 1 : 0,
      input.imageId ?? null,
      nowIso(),
      id,
    );
    writeComponents(db, id, input.mode ?? before.mode, input.components);
    const after = getBuild(db, id);
    logEvent(db, {
      action: 'build_updated',
      entityType: 'build',
      entityId: id,
      summary: tc("Build modificada: {0} ({1} → {2}){3}", name, before.configText, after.configText, before.mode !== after.mode ? tc(" — modo {0}", after.mode === 'active' ? tc("activa") : tc("teórica")) : ''),
      before: Object.fromEntries(before.components.map((c) => [c.slot, c.partName + (c.pieceCode ? ` [${c.pieceCode}]` : '')])),
      after: Object.fromEntries(after.components.map((c) => [c.slot, c.partName + (c.pieceCode ? ` [${c.pieceCode}]` : '')])),
    });
  });
}

export function setBuildFavorite(db: Db, id: number, favorite: boolean) {
  db.run('UPDATE builds SET favorite = ? WHERE id = ?', favorite ? 1 : 0, id);
}

export function setBuildMode(db: Db, id: number, mode: 'theoretical' | 'active') {
  const b = getBuild(db, id);
  updateBuild(db, id, {
    name: b.name,
    description: b.description,
    notes: b.notes,
    strategy: b.strategy,
    mode,
    favorite: b.favorite,
    components: Object.fromEntries(b.components.map((c) => [c.slot, { partId: c.partId, pieceId: mode === 'active' ? c.pieceId : null }])),
  });
}

export function duplicateBuild(db: Db, id: number): number {
  const b = getBuild(db, id);
  return db.tx(() => {
    const nid = db.insert(
      'INSERT INTO builds(name, description, notes, strategy, mode, favorite, image_id) VALUES (?,?,?,?,?,?,?)',
      `${b.name} (copia)`,
      b.description,
      b.notes,
      b.strategy,
      'theoretical',
      0,
      b.imageId,
    );
    writeComponents(db, nid, 'theoretical', Object.fromEntries(b.components.map((c) => [c.slot, { partId: c.partId }])));
    logEvent(db, { action: 'build_duplicated', entityType: 'build', entityId: nid, summary: tc("Build duplicada: {0} → {1} (copia) (teórica)", b.name, b.name) });
    return nid;
  });
}

export function deleteBuild(db: Db, id: number) {
  const b = getBuild(db, id);
  db.tx(() => {
    db.run('DELETE FROM entity_tags WHERE entity_type = ? AND entity_id = ?', 'build', id);
    db.run('DELETE FROM builds WHERE id = ?', id);
    logEvent(db, {
      action: 'build_deleted',
      entityType: 'build',
      entityId: id,
      summary: tc("Build eliminada: {0} ({1}){2}", b.name, b.configText, b.mode === 'active' ? tc(" — reservas liberadas") : ''),
    });
  });
}

export function addBattle(db: Db, buildId: number, r: { battleDate: string; result: 'win' | 'loss' | 'draw'; finishType?: string | null; opponent?: string | null; notes?: string | null }) {
  assert(db.get('SELECT 1 FROM builds WHERE id = ?', buildId), 'not_found', tc("Build no encontrada"));
  assert(['win', 'loss', 'draw'].includes(r.result), 'invalid', tc("Resultado no válido"));
  return db.insert(
    'INSERT INTO battle_results(build_id, battle_date, result, finish_type, opponent, notes) VALUES (?,?,?,?,?,?)',
    buildId,
    r.battleDate || new Date().toISOString().slice(0, 10),
    r.result,
    cleanStr(r.finishType),
    cleanStr(r.opponent),
    cleanStr(r.notes),
  );
}

export function deleteBattle(db: Db, battleId: number) {
  db.run('DELETE FROM battle_results WHERE id = ?', battleId);
}

/** Monta físicamente una build activa en un Beyblade de la colección. */
export function assembleBuild(db: Db, buildId: number, beybladeId: number, opts: { allowTakeFromOther?: boolean; allowReserved?: boolean } = {}) {
  const b = getBuild(db, buildId);
  if (b.mode !== 'active') throw new VaultError('invalid', tc("Sólo se pueden montar builds activas (con piezas reservadas)"));
  const target: Partial<Record<Slot, number>> = {};
  for (const c of b.components) target[c.slot] = c.pieceId!;
  return applyConfiguration(db, beybladeId, target, { ...opts, forBuildId: buildId, summaryPrefix: `Montada la build "${b.name}"` });
}

/** Piezas del catálogo compartidas por varias builds y cuántas unidades tengo de cada una. */
export function sharedPartWarnings(db: Db) {
  const rows = db.all<any>(
    `SELECT bc.part_id, p.name, p.kind, COUNT(DISTINCT bc.build_id) builds, GROUP_CONCAT(DISTINCT b.name) build_names,
       (SELECT COUNT(*) FROM physical_pieces x WHERE x.part_id = bc.part_id AND x.status IN ('owned','damaged')) owned
     FROM build_components bc JOIN catalog_parts p ON p.id = bc.part_id JOIN builds b ON b.id = bc.build_id
     GROUP BY bc.part_id HAVING COUNT(DISTINCT bc.build_id) > 1 ORDER BY builds DESC`,
  );
  return rows.map((r) => ({
    partId: r.part_id as number,
    name: r.name as string,
    kind: r.kind as string,
    builds: Number(r.builds),
    buildNames: String(r.build_names ?? '').split(','),
    owned: Number(r.owned),
    /** true si no tengo suficientes unidades para montar todas a la vez. */
    shortage: Number(r.owned) < Number(r.builds),
  }));
}

export function compareBuilds(db: Db, ids: number[]) {
  return ids.map((id) => getBuild(db, id));
}

export interface MountComboInput {
  /** Nombre de la combinación (p. ej. "WizardRod 1-60 Hexa"). */
  name: string;
  strategy?: string | null;
  description?: string | null;
  /** Beyblade donde se monta. */
  beybladeId: number;
  /** Unidad física elegida para cada ranura de la combinación. */
  pieces: Partial<Record<Slot, number>>;
  /** Guardar también la combinación en Mis builds (si ya existe una igual, se reutiliza). */
  saveBuild?: boolean;
}

/**
 * Monta una combinación (de Competitivo) en un Beyblade con las unidades elegidas.
 * Las piezas montadas en otros Beyblades se mueven (esa ranura queda vacía) y las ranuras del
 * Beyblade destino que no forman parte de la combinación quedan libres.
 */
export function mountCombo(db: Db, input: MountComboInput) {
  const slots = Object.keys(input.pieces) as Slot[];
  assert(slots.length > 0, 'invalid', tc("La combinación no tiene piezas"));
  return db.tx(() => {
    const components: Partial<Record<Slot, { partId: number }>> = {};
    for (const slot of slots) {
      assert(SLOTS.includes(slot), 'invalid_slot', tc("Ranura no válida: {0}", slot));
      const r = db.get<any>('SELECT part_id, status FROM physical_pieces WHERE id = ?', input.pieces[slot]);
      assert(r, 'not_found', tc("Pieza física no encontrada"));
      components[slot] = { partId: r.part_id };
    }
    // Ranuras del destino que no usa la combinación (p. ej. un Lock Chip al montar un combo BX).
    const target: Partial<Record<Slot, number | null>> = { ...input.pieces };
    for (const c of db.all<any>('SELECT slot FROM current_configurations WHERE beyblade_id = ?', input.beybladeId)) {
      if (!(c.slot in target)) target[c.slot as Slot] = null;
    }
    const result = applyConfiguration(db, input.beybladeId, target, { allowTakeFromOther: true, allowReserved: true, summaryPrefix: tc("Montado el combo \"{0}\"", input.name) });

    let buildId: number | null = null;
    let buildCreated = false;
    if (input.saveBuild) {
      const want = slots.map((s) => `${s}:${components[s]!.partId}`).sort().join('|');
      const existing = db
        .all<any>(`SELECT build_id, GROUP_CONCAT(slot || ':' || part_id, '|') k FROM (SELECT * FROM build_components ORDER BY slot, part_id) GROUP BY build_id`)
        .find((b) => String(b.k).split('|').sort().join('|') === want);
      if (existing) buildId = existing.build_id;
      else {
        buildId = createBuild(db, {
          name: input.name,
          strategy: input.strategy && (STRATEGIES as readonly string[]).includes(input.strategy) ? input.strategy : 'balance',
          mode: 'theoretical',
          description: input.description ?? null,
          components,
        });
        buildCreated = true;
      }
    }
    return { ...result, buildId, buildCreated };
  });
}

/** Beyblades que ahora mismo llevan montada exactamente esta build (mismas piezas en las mismas ranuras). */
export function buildMountedOn(db: Db, buildId: number): { id: number; name: string }[] {
  const want = db.all<any>('SELECT slot, part_id FROM build_components WHERE build_id = ?', buildId);
  if (!want.length) return [];
  const key = (rows: { slot: string; part_id: number }[]) => rows.map((r) => `${r.slot}:${r.part_id}`).sort().join('|');
  const wanted = key(want);
  const candidates = db.all<any>(
    `SELECT DISTINCT b.id, b.name FROM current_configurations cc JOIN collection_beyblades b ON b.id = cc.beyblade_id
     JOIN physical_pieces pp ON pp.id = cc.piece_id WHERE b.status = 'active' AND cc.slot = ? AND pp.part_id = ?`,
    want[0].slot,
    want[0].part_id,
  );
  return candidates.filter((b) => key(db.all<any>('SELECT cc.slot, pp.part_id FROM current_configurations cc JOIN physical_pieces pp ON pp.id = cc.piece_id WHERE cc.beyblade_id = ?', b.id)) === wanted).map((b) => ({ id: b.id, name: b.name }));
}
