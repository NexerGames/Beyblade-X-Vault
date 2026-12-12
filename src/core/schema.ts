/**
 * Esquema SQLite de Beyblade X Vault.
 *
 * Separación estricta:
 *  - CATÁLOGO GLOBAL: brands, catalog_sources, catalog_parts (+ vistas blade_catalog,
 *    ratchet_catalog, bit_catalog), catalog_beyblades, catalog_beyblade_parts,
 *    catalog_products, product_components, catalog_sync_*.
 *  - COLECCIÓN PERSONAL: collection_packs, collection_beyblades, physical_pieces,
 *    original_configurations(+_components), current_configurations, builds,
 *    build_components, reservations, battle_results, history_events, tags.
 *
 * Las migraciones se aplican en orden y nunca se modifican una vez publicadas:
 * los cambios futuros se añaden como nuevas entradas del array.
 */

const SLOT_CHECK = `('blade','ratchet_blade','lock_chip','main_blade','over_blade','metal_blade','assist_blade','ratchet','ratchet_bit','bit')`;
const KIND_CHECK = `('blade','ratchet_blade','lock_chip','main_blade','over_blade','metal_blade','assist_blade','ratchet','ratchet_bit','bit','other')`;
const TS = `(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`;

const M1 = `
CREATE TABLE _guard (key TEXT PRIMARY KEY);

CREATE TABLE brands (
  id   INTEGER PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);
INSERT INTO brands(id, code, name) VALUES (1,'takara_tomy','Takara Tomy'),(2,'hasbro','Hasbro'),(3,'other','Otra / Desconocida');

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE images (
  id            INTEGER PRIMARY KEY,
  mime          TEXT NOT NULL,
  data          BLOB NOT NULL,
  thumb         BLOB,
  width         INTEGER,
  height        INTEGER,
  byte_size     INTEGER NOT NULL,
  original_name TEXT,
  remote_url    TEXT,
  created_at    TEXT NOT NULL DEFAULT ${TS}
);
CREATE UNIQUE INDEX ux_images_remote ON images(remote_url) WHERE remote_url IS NOT NULL;

CREATE TABLE catalog_sources (
  id           INTEGER PRIMARY KEY,
  key          TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  url          TEXT,
  kind         TEXT NOT NULL CHECK (kind IN ('api','html','file','manual','seed')),
  enabled      INTEGER NOT NULL DEFAULT 1,
  description  TEXT,
  license      TEXT,
  last_sync_at TEXT,
  last_status  TEXT,
  last_error   TEXT
);

CREATE TABLE catalog_parts (
  id                 INTEGER PRIMARY KEY,
  uid                TEXT NOT NULL UNIQUE,
  kind               TEXT NOT NULL CHECK (kind IN ${KIND_CHECK}),
  name               TEXT NOT NULL,
  abbreviation       TEXT,
  jp_name            TEXT,
  western_name       TEXT,
  aliases            TEXT NOT NULL DEFAULT '',
  system             TEXT,
  part_type          TEXT,
  spin               TEXT,
  weight_g           REAL,
  description        TEXT,
  stats_json         TEXT,
  first_product_code TEXT,
  release_jp         TEXT,
  release_west       TEXT,
  image_url          TEXT,
  image_id           INTEGER REFERENCES images(id) ON DELETE SET NULL,
  source_id          INTEGER REFERENCES catalog_sources(id),
  source_ref         TEXT,
  source_url         TEXT,
  verification       TEXT NOT NULL DEFAULT 'pending' CHECK (verification IN ('complete','pending','user')),
  user_modified      INTEGER NOT NULL DEFAULT 0,
  notes              TEXT,
  created_at         TEXT NOT NULL DEFAULT ${TS},
  updated_at         TEXT NOT NULL DEFAULT ${TS}
);
CREATE UNIQUE INDEX ux_parts_kind_name ON catalog_parts(kind, lower(name));

CREATE VIEW blade_catalog   AS SELECT * FROM catalog_parts WHERE kind IN ('blade','ratchet_blade','lock_chip','main_blade','over_blade','metal_blade','assist_blade');
CREATE VIEW ratchet_catalog AS SELECT * FROM catalog_parts WHERE kind = 'ratchet';
CREATE VIEW bit_catalog     AS SELECT * FROM catalog_parts WHERE kind IN ('bit','ratchet_bit');

CREATE TABLE catalog_beyblades (
  id            INTEGER PRIMARY KEY,
  uid           TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  western_name  TEXT,
  jp_name       TEXT,
  system        TEXT,
  bey_type      TEXT,
  spin          TEXT,
  color_variant TEXT,
  description   TEXT,
  image_url     TEXT,
  image_id      INTEGER REFERENCES images(id) ON DELETE SET NULL,
  source_id     INTEGER REFERENCES catalog_sources(id),
  source_ref    TEXT,
  source_url    TEXT,
  verification  TEXT NOT NULL DEFAULT 'pending' CHECK (verification IN ('complete','pending','user')),
  user_modified INTEGER NOT NULL DEFAULT 0,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT ${TS},
  updated_at    TEXT NOT NULL DEFAULT ${TS}
);

-- Montaje oficial de fábrica según el catálogo.
CREATE TABLE catalog_beyblade_parts (
  beyblade_id INTEGER NOT NULL REFERENCES catalog_beyblades(id) ON DELETE CASCADE,
  slot        TEXT NOT NULL CHECK (slot IN ${SLOT_CHECK}),
  part_id     INTEGER NOT NULL REFERENCES catalog_parts(id),
  PRIMARY KEY (beyblade_id, slot)
);

CREATE TABLE catalog_products (
  id            INTEGER PRIMARY KEY,
  uid           TEXT NOT NULL UNIQUE,
  brand_id      INTEGER NOT NULL REFERENCES brands(id),
  product_code  TEXT,
  name          TEXT NOT NULL,
  jp_name       TEXT,
  product_type  TEXT NOT NULL DEFAULT 'other' CHECK (product_type IN ('single','starter','booster','random_booster','multipack','dual_pack','deck_set','battle_set','other')),
  series        TEXT,
  system        TEXT,
  region        TEXT,
  release_date  TEXT,
  price_text    TEXT,
  image_url     TEXT,
  image_id      INTEGER REFERENCES images(id) ON DELETE SET NULL,
  official_url  TEXT,
  source_id     INTEGER REFERENCES catalog_sources(id),
  source_ref    TEXT,
  source_url    TEXT,
  verification  TEXT NOT NULL DEFAULT 'pending' CHECK (verification IN ('complete','pending','user')),
  user_modified INTEGER NOT NULL DEFAULT 0,
  notes         TEXT,
  created_at    TEXT NOT NULL DEFAULT ${TS},
  updated_at    TEXT NOT NULL DEFAULT ${TS}
);
-- No es UNIQUE: Takara Tomy reutiliza los códigos "-00" para artículos de evento distintos.
CREATE INDEX ix_products_code ON catalog_products(brand_id, product_code);

CREATE TABLE product_components (
  id           INTEGER PRIMARY KEY,
  product_id   INTEGER NOT NULL REFERENCES catalog_products(id) ON DELETE CASCADE,
  beyblade_id  INTEGER REFERENCES catalog_beyblades(id),
  part_id      INTEGER REFERENCES catalog_parts(id),
  quantity     INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  variant_code TEXT,
  is_random    INTEGER NOT NULL DEFAULT 0,
  notes        TEXT,
  CHECK ((beyblade_id IS NULL) <> (part_id IS NULL))
);
CREATE UNIQUE INDEX ux_product_components ON product_components(product_id, IFNULL(beyblade_id,0), IFNULL(part_id,0), IFNULL(variant_code,''));

-- ===================== COLECCIÓN PERSONAL =====================

CREATE TABLE collection_packs (
  id                    INTEGER PRIMARY KEY,
  catalog_product_id    INTEGER REFERENCES catalog_products(id) ON DELETE SET NULL,
  name                  TEXT NOT NULL,
  brand_id              INTEGER NOT NULL REFERENCES brands(id),
  product_code          TEXT,
  reference             TEXT,
  series                TEXT,
  product_type          TEXT NOT NULL DEFAULT 'other',
  purchase_date         TEXT,
  price_cents           INTEGER,
  currency              TEXT NOT NULL DEFAULT 'EUR',
  store                 TEXT,
  region                TEXT,
  status                TEXT NOT NULL DEFAULT 'in_collection' CHECK (status IN ('in_collection','sold','lost','gifted','traded','other')),
  estimated_value_cents INTEGER,
  favorite              INTEGER NOT NULL DEFAULT 0,
  notes                 TEXT,
  image_id              INTEGER REFERENCES images(id) ON DELETE SET NULL,
  created_at            TEXT NOT NULL DEFAULT ${TS},
  updated_at            TEXT NOT NULL DEFAULT ${TS}
);

CREATE TABLE collection_beyblades (
  id                  INTEGER PRIMARY KEY,
  pack_id             INTEGER REFERENCES collection_packs(id),
  catalog_beyblade_id INTEGER REFERENCES catalog_beyblades(id) ON DELETE SET NULL,
  name                TEXT NOT NULL,
  brand_id            INTEGER NOT NULL REFERENCES brands(id),
  status              TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  favorite            INTEGER NOT NULL DEFAULT 0,
  notes               TEXT,
  image_id            INTEGER REFERENCES images(id) ON DELETE SET NULL,
  created_at          TEXT NOT NULL DEFAULT ${TS},
  updated_at          TEXT NOT NULL DEFAULT ${TS}
);
CREATE INDEX ix_beyblades_pack ON collection_beyblades(pack_id);

-- Unidades físicas: una fila por pieza real. Nunca cantidades genéricas.
CREATE TABLE physical_pieces (
  id                 INTEGER PRIMARY KEY,
  code               TEXT NOT NULL UNIQUE,
  part_id            INTEGER NOT NULL REFERENCES catalog_parts(id),
  brand_id           INTEGER NOT NULL REFERENCES brands(id),
  color              TEXT,
  origin_pack_id     INTEGER REFERENCES collection_packs(id) ON DELETE SET NULL,
  origin_beyblade_id INTEGER REFERENCES collection_beyblades(id) ON DELETE SET NULL,
  acquired_date      TEXT,
  status             TEXT NOT NULL DEFAULT 'owned' CHECK (status IN ('owned','damaged','sold','lost')),
  location           TEXT,
  notes              TEXT,
  image_id           INTEGER REFERENCES images(id) ON DELETE SET NULL,
  created_at         TEXT NOT NULL DEFAULT ${TS},
  updated_at         TEXT NOT NULL DEFAULT ${TS}
);
CREATE INDEX ix_pieces_part ON physical_pieces(part_id);

-- Montaje original de fábrica: inmutable. Las correcciones crean una nueva versión.
CREATE TABLE original_configurations (
  id          INTEGER PRIMARY KEY,
  beyblade_id INTEGER NOT NULL REFERENCES collection_beyblades(id),
  version     INTEGER NOT NULL DEFAULT 1,
  note        TEXT,
  created_at  TEXT NOT NULL DEFAULT ${TS},
  UNIQUE (beyblade_id, version)
);

CREATE TABLE original_configuration_components (
  config_id INTEGER NOT NULL REFERENCES original_configurations(id),
  slot      TEXT NOT NULL CHECK (slot IN ${SLOT_CHECK}),
  part_id   INTEGER NOT NULL REFERENCES catalog_parts(id),
  piece_id  INTEGER REFERENCES physical_pieces(id),
  PRIMARY KEY (config_id, slot)
);

CREATE TRIGGER trg_original_no_update BEFORE UPDATE ON original_configurations
BEGIN SELECT RAISE(ABORT, 'El montaje original de fábrica es inmutable'); END;
CREATE TRIGGER trg_original_comp_no_update BEFORE UPDATE ON original_configuration_components
BEGIN SELECT RAISE(ABORT, 'El montaje original de fábrica es inmutable'); END;
CREATE TRIGGER trg_original_no_delete BEFORE DELETE ON original_configurations
WHEN NOT EXISTS (SELECT 1 FROM _guard WHERE key = 'allow_original_delete')
BEGIN SELECT RAISE(ABORT, 'El montaje original de fábrica no se puede eliminar'); END;
CREATE TRIGGER trg_original_comp_no_delete BEFORE DELETE ON original_configuration_components
WHEN NOT EXISTS (SELECT 1 FROM _guard WHERE key = 'allow_original_delete')
BEGIN SELECT RAISE(ABORT, 'El montaje original de fábrica no se puede eliminar'); END;

-- Montaje actual. UNIQUE(piece_id) garantiza que una pieza física no puede estar
-- montada en dos Beyblades (ni en dos ranuras) a la vez.
CREATE TABLE current_configurations (
  beyblade_id INTEGER NOT NULL REFERENCES collection_beyblades(id),
  slot        TEXT NOT NULL CHECK (slot IN ${SLOT_CHECK}),
  piece_id    INTEGER NOT NULL UNIQUE REFERENCES physical_pieces(id),
  mounted_at  TEXT NOT NULL DEFAULT ${TS},
  PRIMARY KEY (beyblade_id, slot)
);

-- Una pieza vendida o perdida no puede quedar montada.
CREATE TRIGGER trg_mount_requires_owned BEFORE INSERT ON current_configurations
WHEN (SELECT status FROM physical_pieces WHERE id = NEW.piece_id) IN ('sold','lost')
BEGIN SELECT RAISE(ABORT, 'No se puede montar una pieza vendida o perdida'); END;

CREATE TABLE builds (
  id          INTEGER PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  notes       TEXT,
  strategy    TEXT NOT NULL DEFAULT 'balance' CHECK (strategy IN ('attack','defense','stamina','balance','other')),
  mode        TEXT NOT NULL DEFAULT 'theoretical' CHECK (mode IN ('theoretical','active')),
  favorite    INTEGER NOT NULL DEFAULT 0,
  image_id    INTEGER REFERENCES images(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT ${TS},
  updated_at  TEXT NOT NULL DEFAULT ${TS}
);

CREATE TABLE build_components (
  build_id INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  slot     TEXT NOT NULL CHECK (slot IN ${SLOT_CHECK}),
  part_id  INTEGER NOT NULL REFERENCES catalog_parts(id),
  piece_id INTEGER REFERENCES physical_pieces(id),
  PRIMARY KEY (build_id, slot)
);

-- Reservas de builds activas. UNIQUE(piece_id): una pieza sólo puede reservarla una build.
CREATE TABLE reservations (
  id         INTEGER PRIMARY KEY,
  piece_id   INTEGER NOT NULL UNIQUE REFERENCES physical_pieces(id),
  build_id   INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT ${TS}
);

CREATE TABLE battle_results (
  id          INTEGER PRIMARY KEY,
  build_id    INTEGER NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  battle_date TEXT NOT NULL,
  result      TEXT NOT NULL CHECK (result IN ('win','loss','draw')),
  finish_type TEXT CHECK (finish_type IN ('spin','over','burst','xtreme','other')),
  opponent    TEXT,
  notes       TEXT,
  created_at  TEXT NOT NULL DEFAULT ${TS}
);

CREATE TABLE tags (
  id    INTEGER PRIMARY KEY,
  name  TEXT NOT NULL UNIQUE COLLATE NOCASE,
  color TEXT
);
CREATE TABLE entity_tags (
  tag_id      INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('pack','beyblade','piece','build')),
  entity_id   INTEGER NOT NULL,
  PRIMARY KEY (tag_id, entity_type, entity_id)
);

-- Historial: sin claves foráneas para que sobreviva a borrados.
CREATE TABLE history_events (
  id            INTEGER PRIMARY KEY,
  created_at    TEXT NOT NULL DEFAULT ${TS},
  action        TEXT NOT NULL,
  entity_type   TEXT,
  entity_id     INTEGER,
  beyblade_id   INTEGER,
  beyblade_name TEXT,
  summary       TEXT NOT NULL,
  pieces_json   TEXT,
  before_json   TEXT,
  after_json    TEXT
);
CREATE INDEX ix_history_bey ON history_events(beyblade_id);
CREATE INDEX ix_history_date ON history_events(created_at);

-- ===================== SINCRONIZACIÓN Y BACKUPS =====================

CREATE TABLE backups (
  id         INTEGER PRIMARY KEY,
  file_path  TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT ${TS},
  reason     TEXT NOT NULL,
  byte_size  INTEGER,
  integrity  TEXT
);

CREATE TABLE catalog_sync_history (
  id           INTEGER PRIMARY KEY,
  started_at   TEXT NOT NULL DEFAULT ${TS},
  finished_at  TEXT,
  trigger      TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','success','partial','failed','offline','applied')),
  summary_json TEXT,
  error_text   TEXT,
  backup_id    INTEGER REFERENCES backups(id) ON DELETE SET NULL
);

CREATE TABLE catalog_sync_staging (
  id           INTEGER PRIMARY KEY,
  sync_id      INTEGER NOT NULL REFERENCES catalog_sync_history(id) ON DELETE CASCADE,
  source_key   TEXT NOT NULL,
  entity       TEXT NOT NULL CHECK (entity IN ('part','beyblade','product')),
  uid          TEXT NOT NULL,
  title        TEXT NOT NULL,
  change_type  TEXT NOT NULL CHECK (change_type IN ('new','modified','conflict')),
  incomplete   INTEGER NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  diff_json    TEXT,
  payload_hash TEXT NOT NULL,
  decision     TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','accepted','rejected','superseded')),
  decided_at   TEXT
);
CREATE INDEX ix_staging_decision ON catalog_sync_staging(decision);

CREATE TABLE catalog_rejections (
  source_key   TEXT NOT NULL,
  uid          TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  rejected_at  TEXT NOT NULL DEFAULT ${TS},
  PRIMARY KEY (source_key, uid, payload_hash)
);
`;

/** v2: datos competitivos (meta de torneos). Separados del catálogo y de la colección. */
const M2 = `
CREATE TABLE meta_snapshots (
  id          INTEGER PRIMARY KEY,
  period      TEXT NOT NULL,
  source      TEXT NOT NULL,
  fetched_at  TEXT NOT NULL DEFAULT ${TS},
  scope_json  TEXT,
  UNIQUE (period, source)
);

CREATE TABLE meta_combos (
  snapshot_id  INTEGER NOT NULL REFERENCES meta_snapshots(id) ON DELETE CASCADE,
  rank         INTEGER NOT NULL,
  combo_key    TEXT NOT NULL,
  display_name TEXT NOT NULL,
  parts_json   TEXT NOT NULL,
  blade_type   TEXT,
  top_cuts     INTEGER NOT NULL,
  wins         INTEGER NOT NULL,
  first_rate   REAL,
  win_share    REAL,
  usage        REAL,
  tier         TEXT,
  PRIMARY KEY (snapshot_id, combo_key)
);

CREATE TABLE meta_blades (
  snapshot_id  INTEGER NOT NULL REFERENCES meta_snapshots(id) ON DELETE CASCADE,
  rank         INTEGER NOT NULL,
  blade_key    TEXT NOT NULL,
  name         TEXT NOT NULL,
  name_hasbro  TEXT,
  blade_type   TEXT,
  line         TEXT,
  integrated   TEXT,
  top_cuts     INTEGER NOT NULL,
  wins         INTEGER NOT NULL,
  first_rate   REAL,
  win_share    REAL,
  usage        REAL,
  tier         TEXT,
  best_combo_json TEXT,
  PRIMARY KEY (snapshot_id, blade_key)
);

CREATE TABLE meta_tournaments (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  date         TEXT,
  region       TEXT,
  country      TEXT,
  city         TEXT,
  format       TEXT,
  ruleset      TEXT,
  player_count INTEGER,
  origin       TEXT,
  source_url   TEXT,
  winner_json  TEXT,
  top_json     TEXT,
  fetched_at   TEXT NOT NULL DEFAULT ${TS}
);
CREATE INDEX ix_meta_tournaments_date ON meta_tournaments(date);
`;

/** M3: precio que el usuario anota para cada producto y lista de deseos (Mejores compras). */
const M3 = `
CREATE TABLE product_prices (
  product_id  INTEGER PRIMARY KEY REFERENCES catalog_products(id) ON DELETE CASCADE,
  amount      REAL NOT NULL CHECK (amount >= 0),
  currency    TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT ${TS}
);
-- Piezas que el wiki renombró: "from" es la misma pieza que "to" (p. ej. BearScratch = Savage Bear).
CREATE TABLE part_merges (
  from_uid    TEXT PRIMARY KEY,
  to_uid      TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT ${TS}
);
CREATE TABLE wishlist (
  product_id  INTEGER PRIMARY KEY REFERENCES catalog_products(id) ON DELETE CASCADE,
  added_at    TEXT NOT NULL DEFAULT ${TS}
);
`;

export const MIGRATIONS: string[] = [M1, M2, M3];
