-- ECB native daily nominal indices. Year packs keep long chart reads bounded.
CREATE TABLE indices_assets (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  flag TEXT NOT NULL,
  series_key TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE indices_years (
  code TEXT NOT NULL,
  year TEXT NOT NULL,
  points_json TEXT NOT NULL CHECK(json_valid(points_json)),
  fetched_at TEXT NOT NULL,
  PRIMARY KEY(code, year)
) WITHOUT ROWID;

CREATE TABLE indices_summaries (
  period TEXT PRIMARY KEY,
  payload_json TEXT NOT NULL CHECK(json_valid(payload_json))
) WITHOUT ROWID;

CREATE TABLE indices_sync (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  revision INTEGER NOT NULL DEFAULT 0,
  fetched_at TEXT,
  next_attempt INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0,
  lease_owner TEXT,
  failures INTEGER NOT NULL DEFAULT 0
);
INSERT INTO indices_sync(id) VALUES(1);
