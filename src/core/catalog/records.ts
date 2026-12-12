/**
 * Registros normalizados del catálogo, independientes de la fuente.
 * Son también el formato de los ficheros JSON de catálogo (ver docs/FORMATO_CATALOGO.md).
 */
import type { PartKind, ProductType, Slot } from '../../shared/constants';

export interface PartRecord {
  uid: string;
  kind: PartKind;
  name: string;
  abbreviation?: string | null;
  jpName?: string | null;
  westernName?: string | null;
  aliases?: string[];
  system?: string | null;
  type?: string | null;
  spin?: string | null;
  weightG?: number | null;
  description?: string | null;
  stats?: Record<string, number> | null;
  firstProductCode?: string | null;
  releaseJp?: string | null;
  releaseWest?: string | null;
  imageUrl?: string | null;
  sourceRef?: string | null;
  sourceUrl?: string | null;
  incomplete?: boolean;
  createOnly?: string[];
}

export interface BeybladeRecord {
  uid: string;
  name: string;
  westernName?: string | null;
  jpName?: string | null;
  system?: string | null;
  type?: string | null;
  spin?: string | null;
  colorVariant?: string | null;
  description?: string | null;
  imageUrl?: string | null;
  /** Montaje oficial: ranura -> uid de pieza del catálogo. */
  parts: Partial<Record<Slot, string>>;
  sourceRef?: string | null;
  sourceUrl?: string | null;
  incomplete?: boolean;
  createOnly?: string[];
}

export interface ProductContentRecord {
  beyblade?: string;
  part?: string;
  quantity?: number;
  variant?: string | null;
  random?: boolean;
}

export interface ProductRecord {
  uid: string;
  brand: 'takara_tomy' | 'hasbro' | 'other';
  code?: string | null;
  name: string;
  jpName?: string | null;
  productType?: ProductType;
  series?: string | null;
  system?: string | null;
  region?: string | null;
  releaseDate?: string | null;
  priceText?: string | null;
  imageUrl?: string | null;
  officialUrl?: string | null;
  contents?: ProductContentRecord[];
  sourceRef?: string | null;
  sourceUrl?: string | null;
  incomplete?: boolean;
  createOnly?: string[];
}

export interface SourceFailure {
  ref: string;
  error: string;
}

export interface SourceResult {
  parts: PartRecord[];
  beyblades: BeybladeRecord[];
  products: ProductRecord[];
  failures: SourceFailure[];
  notes?: string[];
  /** Piezas duplicadas por un renombrado del wiki: from_uid es la misma pieza que to_uid. */
  merges?: { from: string; to: string }[];
}

export const emptyResult = (): SourceResult => ({ parts: [], beyblades: [], products: [], failures: [], notes: [] });

/** Fichero de catálogo intercambiable (importación / exportación / semilla). */
export interface CatalogFile {
  format: 'beyblade-x-vault-catalog';
  version: 1;
  generatedAt?: string;
  source?: { key: string; name: string; url?: string; license?: string; description?: string };
  parts?: PartRecord[];
  beyblades?: BeybladeRecord[];
  products?: ProductRecord[];
  mergedParts?: { from: string; to: string }[];
}
