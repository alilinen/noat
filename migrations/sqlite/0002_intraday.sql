CREATE TABLE intraday_history (
  bucket INTEGER PRIMARY KEY,
  captured_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  catalog_json TEXT NOT NULL CHECK (json_valid(catalog_json))
);
