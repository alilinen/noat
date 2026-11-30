CREATE TABLE asset_catalog (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  assets_json TEXT NOT NULL CHECK (json_valid(assets_json))
);

CREATE TABLE latest_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  schema_version INTEGER NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  generated_at TEXT NOT NULL,
  data_kind TEXT NOT NULL CHECK (data_kind IN ('market', 'fixture')),
  quotes_json TEXT NOT NULL CHECK (json_valid(quotes_json))
);
