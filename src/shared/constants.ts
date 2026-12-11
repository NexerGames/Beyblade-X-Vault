// Constantes compartidas entre el proceso principal y la interfaz.

export const SLOTS = ['blade', 'ratchet_blade', 'lock_chip', 'main_blade', 'over_blade', 'metal_blade', 'assist_blade', 'ratchet', 'ratchet_bit', 'bit'] as const;
export type Slot = (typeof SLOTS)[number];
export type PartKind = Slot | 'other';
export const PART_KINDS: PartKind[] = [...SLOTS, 'other'];

/** Ranuras de un Beyblade estándar (BX/UX). */
export const BASIC_SLOTS: Slot[] = ['blade', 'ratchet', 'bit'];
/** Ranuras de la Custom Line (CX): el Blade se divide en Lock Chip + Main Blade + Assist Blade. */
export const CX_SLOTS: Slot[] = ['lock_chip', 'main_blade', 'assist_blade', 'ratchet', 'bit'];

/** Estructuras de montaje conocidas. Se pueden añadir más sin tocar la base de datos. */
export const LAYOUTS: { key: string; label: string; slots: Slot[] }[] = [
  { key: 'basic', label: 'Estándar (Blade + Ratchet + Bit)', slots: ['blade', 'ratchet', 'bit'] },
  { key: 'cx', label: 'Custom Line (Lock Chip + Main + Assist)', slots: ['lock_chip', 'main_blade', 'assist_blade', 'ratchet', 'bit'] },
  { key: 'cx_expand', label: 'Custom Line Expand (Over + Metal Blade)', slots: ['lock_chip', 'over_blade', 'metal_blade', 'assist_blade', 'ratchet', 'bit'] },
  { key: 'ratchet_blade', label: 'Blade con Ratchet integrado + Bit', slots: ['ratchet_blade', 'bit'] },
  { key: 'cx_ratchet_bit', label: 'Custom Line + Bit con Ratchet integrado', slots: ['lock_chip', 'main_blade', 'assist_blade', 'ratchet_bit'] },
];

export function layoutForSlots(slots: string[]): string {
  const set = new Set(slots);
  const exact = LAYOUTS.find((l) => l.slots.length === set.size && l.slots.every((s) => set.has(s)));
  if (exact) return exact.key;
  if (set.has('ratchet_blade')) return 'ratchet_blade';
  if (set.has('over_blade') || set.has('metal_blade')) return 'cx_expand';
  if (set.has('ratchet_bit')) return 'cx_ratchet_bit';
  if (set.has('lock_chip') || set.has('main_blade')) return 'cx';
  return 'basic';
}

export const KIND_LABEL: Record<PartKind, string> = {
  blade: 'Blade',
  ratchet_blade: 'Blade con Ratchet integrado',
  lock_chip: 'Lock Chip',
  main_blade: 'Main Blade',
  assist_blade: 'Assist Blade',
  over_blade: 'Over Blade',
  metal_blade: 'Metal Blade',
  ratchet: 'Ratchet',
  ratchet_bit: 'Bit con Ratchet integrado',
  bit: 'Bit',
  other: 'Otra pieza',
};

export function familySql(family: Family, col = 'p.kind'): string {
  return `${col} IN (${FAMILY_KINDS[family].map((k) => `'${k}'`).join(',')})`;
}

/** Agrupación en tres familias para el inventario. */
export type Family = 'blade' | 'ratchet' | 'bit' | 'other';
export const FAMILY_KINDS: Record<Family, PartKind[]> = {
  blade: ['blade', 'ratchet_blade', 'lock_chip', 'main_blade', 'over_blade', 'metal_blade', 'assist_blade'],
  ratchet: ['ratchet'],
  bit: ['bit', 'ratchet_bit'],
  other: ['other'],
};
export const FAMILY_LABEL: Record<Family, string> = { blade: 'Blades', ratchet: 'Ratchets', bit: 'Bits', other: 'Otras' };
export function kindFamily(kind: PartKind): Family {
  if (kind === 'ratchet') return 'ratchet';
  if (kind === 'bit' || kind === 'ratchet_bit') return 'bit';
  if (kind === 'other') return 'other';
  return 'blade';
}

export const BRANDS = [
  { id: 1, code: 'takara_tomy', name: 'Takara Tomy' },
  { id: 2, code: 'hasbro', name: 'Hasbro' },
  { id: 3, code: 'other', name: 'Otra / Desconocida' },
] as const;
export const BRAND_NAME: Record<number, string> = { 1: 'Takara Tomy', 2: 'Hasbro', 3: 'Otra' };
export const BRAND_ID_BY_CODE: Record<string, number> = { takara_tomy: 1, hasbro: 2, other: 3 };

export const PRODUCT_TYPES = ['single', 'starter', 'booster', 'random_booster', 'multipack', 'dual_pack', 'deck_set', 'battle_set', 'other'] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];
export const PRODUCT_TYPE_LABEL: Record<ProductType, string> = {
  single: 'Beyblade individual',
  starter: 'Starter Pack',
  booster: 'Booster Pack',
  random_booster: 'Random Booster',
  multipack: 'Multipack',
  dual_pack: 'Dual Pack',
  deck_set: 'Deck Set',
  battle_set: 'Set de batalla',
  other: 'Otro producto',
};

export const PACK_STATUS = ['in_collection', 'sold', 'lost', 'gifted', 'traded', 'other'] as const;
export type PackStatus = (typeof PACK_STATUS)[number];
export const PACK_STATUS_LABEL: Record<PackStatus, string> = {
  in_collection: 'En colección',
  sold: 'Vendido',
  lost: 'Perdido',
  gifted: 'Regalado',
  traded: 'Intercambiado',
  other: 'Otro',
};

/** Estado de propiedad almacenado. */
export const PIECE_STATUS = ['owned', 'damaged', 'sold', 'lost'] as const;
export type PieceStatus = (typeof PIECE_STATUS)[number];
/** Estado visible calculado (propiedad + montaje + reservas). */
export type PieceState = 'free' | 'mounted' | 'reserved' | 'sold' | 'lost' | 'damaged';
export const PIECE_STATE_LABEL: Record<PieceState, string> = {
  free: 'Libre',
  mounted: 'Montada',
  reserved: 'Reservada',
  sold: 'Vendida',
  lost: 'Perdida',
  damaged: 'Dañada',
};

export const STRATEGIES = ['attack', 'defense', 'stamina', 'balance', 'other'] as const;
export type Strategy = (typeof STRATEGIES)[number];
export const STRATEGY_LABEL: Record<Strategy, string> = {
  attack: 'Ataque',
  defense: 'Defensa',
  stamina: 'Resistencia',
  balance: 'Equilibrio',
  other: 'Otra',
};

export const FINISH_LABEL: Record<string, string> = {
  spin: 'Spin Finish',
  over: 'Over Finish',
  burst: 'Burst Finish',
  xtreme: 'Xtreme Finish',
  other: 'Otro',
};

export const VERIFICATION_LABEL: Record<string, string> = {
  complete: 'Datos completos',
  pending: 'Pendiente de verificar',
  user: 'Añadido por el usuario',
};

export const HISTORY_ACTION_LABEL: Record<string, string> = {
  pack_added: 'Pack añadido',
  pack_updated: 'Pack modificado',
  pack_deleted: 'Pack eliminado',
  beyblade_added: 'Beyblade añadido',
  beyblade_updated: 'Beyblade modificado',
  beyblade_deleted: 'Beyblade eliminado',
  piece_added: 'Pieza añadida',
  piece_updated: 'Pieza modificada',
  piece_status: 'Cambio de estado de pieza',
  piece_deleted: 'Pieza eliminada',
  assembly_changed: 'Cambio de montaje',
  piece_transferred: 'Pieza transferida',
  factory_restored: 'Restauración de fábrica',
  original_corrected: 'Corrección del montaje original',
  build_created: 'Build creada',
  build_updated: 'Build modificada',
  build_deleted: 'Build eliminada',
  build_duplicated: 'Build duplicada',
  catalog_updated: 'Catálogo actualizado',
  catalog_imported: 'Catálogo importado',
  backup_created: 'Copia de seguridad',
  backup_restored: 'Copia restaurada',
  data_imported: 'Datos importados',
};

export function slotsFor(system: string | null | undefined): Slot[] {
  return system === 'CX' ? CX_SLOTS : BASIC_SLOTS;
}

export function formatConfig(parts: Partial<Record<Slot, string | null | undefined>>): string {
  const out: string[] = [];
  for (const s of SLOTS) if (parts[s]) out.push(parts[s] as string);
  return out.length ? out.join(' / ') : '—';
}
