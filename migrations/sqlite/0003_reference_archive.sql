CREATE TABLE reference_months (
  asset_code TEXT NOT NULL,
  month TEXT NOT NULL,
  policy TEXT NOT NULL DEFAULT 'frankfurter-usd-v1',
  observations_json TEXT NOT NULL CHECK(json_valid(observations_json)),
  content_hash TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  PRIMARY KEY(asset_code, month)
) WITHOUT ROWID;

-- Materialized yearly read bundles avoid scanning hundreds of month rows for Max.
CREATE TABLE reference_years (
  asset_code TEXT NOT NULL,
  year TEXT NOT NULL,
  observations_json TEXT NOT NULL CHECK(json_valid(observations_json)),
  fetched_at TEXT NOT NULL,
  PRIMARY KEY(asset_code, year)
) WITHOUT ROWID;

CREATE TABLE reference_imports (
  month TEXT PRIMARY KEY,
  fetched_at TEXT NOT NULL,
  observations INTEGER NOT NULL,
  assets INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE reference_sync (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT,
  lease_until INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  last_success_at TEXT,
  maintenance_day TEXT,
  reconcile_month TEXT NOT NULL DEFAULT '1948-06'
);
INSERT INTO reference_sync(id) VALUES(1);
CREATE INDEX reference_month_lookup ON reference_months(month);
