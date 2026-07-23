PRAGMA foreign_keys = ON;
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS medicines (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  normalized_company TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Other',
  strength TEXT NOT NULL DEFAULT '',
  form TEXT NOT NULL DEFAULT '',
  pack_description TEXT NOT NULL DEFAULT '',
  units_per_pack REAL NOT NULL DEFAULT 1 CHECK (units_per_pack > 0),
  reorder_level REAL NOT NULL DEFAULT 0 CHECK (reorder_level >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS medicines_search_idx
  ON medicines(normalized_name, normalized_company);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS suppliers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  gst_number TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS suppliers_normalized_name_idx
  ON suppliers(normalized_name);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS purchase_bills (
  id TEXT PRIMARY KEY,
  supplier_id TEXT REFERENCES suppliers(id),
  invoice_number TEXT NOT NULL DEFAULT '',
  bill_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'legacy')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS purchase_bills_date_idx
  ON purchase_bills(bill_date DESC, created_at DESC);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS purchase_lines (
  id TEXT PRIMARY KEY,
  purchase_bill_id TEXT NOT NULL REFERENCES purchase_bills(id) ON DELETE CASCADE,
  medicine_id TEXT NOT NULL REFERENCES medicines(id),
  batch_number TEXT NOT NULL DEFAULT '',
  expiry_date TEXT,
  purchased_quantity REAL NOT NULL CHECK (purchased_quantity >= 0),
  free_quantity REAL NOT NULL DEFAULT 0 CHECK (free_quantity >= 0),
  bill_rate REAL NOT NULL CHECK (bill_rate >= 0),
  discount_percent REAL NOT NULL DEFAULT 0 CHECK (discount_percent >= 0),
  gst_percent REAL NOT NULL DEFAULT 0 CHECK (gst_percent >= 0),
  mrp REAL NOT NULL DEFAULT 0 CHECK (mrp >= 0),
  final_line_total REAL NOT NULL DEFAULT 0 CHECK (final_line_total >= 0),
  effective_cost REAL NOT NULL DEFAULT 0 CHECK (effective_cost >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS purchase_lines_medicine_idx
  ON purchase_lines(medicine_id, created_at DESC);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS inventory_batches (
  id TEXT PRIMARY KEY,
  medicine_id TEXT NOT NULL REFERENCES medicines(id),
  purchase_line_id TEXT REFERENCES purchase_lines(id),
  batch_number TEXT NOT NULL DEFAULT '',
  expiry_date TEXT,
  quantity_on_hand REAL NOT NULL DEFAULT 0 CHECK (quantity_on_hand >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS inventory_batches_medicine_idx
  ON inventory_batches(medicine_id, expiry_date);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS stock_movements (
  id TEXT PRIMARY KEY,
  medicine_id TEXT NOT NULL REFERENCES medicines(id),
  batch_id TEXT REFERENCES inventory_batches(id),
  purchase_line_id TEXT REFERENCES purchase_lines(id),
  movement_type TEXT NOT NULL CHECK (
    movement_type IN ('purchase', 'legacy_import', 'sold', 'damage', 'expiry', 'return', 'correction')
  ),
  quantity_delta REAL NOT NULL CHECK (quantity_delta != 0),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS stock_movements_medicine_idx
  ON stock_movements(medicine_id, created_at DESC);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  created_at TEXT NOT NULL
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS audit_log_entity_idx
  ON audit_log(entity_type, entity_id, created_at DESC);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_attempts (
  key_hash TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  window_started TEXT NOT NULL,
  blocked_until TEXT
);
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS legacy_imports (
  id TEXT PRIMARY KEY,
  import_hash TEXT NOT NULL UNIQUE,
  source_filename TEXT NOT NULL,
  rows_imported INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
