import type { RateDatabase } from './database.ts';
import { parseCatalog, type Asset } from '../domain/catalog.ts';
import { parseSnapshot, type Snapshot } from '../domain/rates.ts';

export async function readCatalog(db: RateDatabase): Promise<Asset[]> {
  const row = await db.prepare('SELECT assets_json AS assets FROM asset_catalog WHERE id = 1').first<{ assets: string }>();
  if (!row) return [];
  const catalog = parseCatalog(JSON.parse(row.assets));
  if (!catalog) throw new Error('Invalid stored asset catalog');
  return catalog;
}

function catalogJson(input: unknown) {
  const catalog = parseCatalog(input);
  if (!catalog) throw new TypeError('Invalid asset catalog');
  return JSON.stringify([...catalog].sort((a, b) => a.code.localeCompare(b.code, 'en')));
}

export async function writeCatalog(db: RateDatabase, input: unknown) {
  await db.prepare(`INSERT INTO asset_catalog (id, assets_json) VALUES (1, ?)
    ON CONFLICT(id) DO UPDATE SET assets_json = excluded.assets_json`).bind(catalogJson(input)).run();
}

type SnapshotRow = { schemaVersion: number; revision: number; generatedAt: string; dataKind: string; quotes: string };
const snapshotFields = 's.schema_version AS schemaVersion, s.revision, s.generated_at AS generatedAt, s.data_kind AS dataKind, s.quotes_json AS quotes';

export async function readSnapshot(db: RateDatabase, catalog: Asset[], allowFixtures = false) {
  const row = await db.prepare(`SELECT ${snapshotFields} FROM latest_snapshot s WHERE s.id = 1`).first<SnapshotRow>();
  if (!row) return null;
  return parseSnapshot({ ...row, quotes: JSON.parse(row.quotes) }, catalog, allowFixtures);
}

export async function readPublishedRates(db: RateDatabase, allowFixtures = false) {
  const row = await db.prepare(`SELECT ${snapshotFields}, c.assets_json AS assets
    FROM latest_snapshot s JOIN asset_catalog c ON c.id = s.id WHERE s.id = 1 AND (s.data_kind = 'market' OR ?)`)
    .bind(allowFixtures ? 1 : 0).first<SnapshotRow & { assets: string }>();
  if (!row) return null;
  const assets = parseCatalog(JSON.parse(row.assets));
  if (!assets) return null;
  const snapshot = parseSnapshot({ ...row, quotes: JSON.parse(row.quotes) }, assets, allowFixtures);
  return snapshot ? { catalog: assets.filter(a => Object.hasOwn(snapshot.quotes, a.code)), snapshot } : null;
}

function snapshotWrite(db: RateDatabase, snapshot: Snapshot) {
  return db.prepare(`INSERT INTO latest_snapshot
    (id, schema_version, revision, generated_at, data_kind, quotes_json) VALUES (1, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET schema_version = excluded.schema_version, revision = excluded.revision,
      generated_at = excluded.generated_at, data_kind = excluded.data_kind, quotes_json = excluded.quotes_json
    WHERE excluded.revision > latest_snapshot.revision OR (excluded.data_kind = 'market' AND latest_snapshot.data_kind = 'fixture')`)
    .bind(snapshot.schemaVersion, snapshot.revision, snapshot.generatedAt, snapshot.dataKind, JSON.stringify(snapshot.quotes));
}

export async function writeSnapshot(db: RateDatabase, input: unknown, catalog: Asset[], allowFixtures = false) {
  const snapshot = parseSnapshot(input, catalog, allowFixtures);
  if (!snapshot) throw new TypeError('Invalid snapshot');
  const result = await snapshotWrite(db, snapshot).run();
  return result.meta.changes === 1;
}

export async function writeMarketSnapshot(db: RateDatabase, input: unknown, catalog: Asset[], needsCatalog = true) {
  if (!needsCatalog) return writeSnapshot(db, input, catalog);
  const snapshot = parseSnapshot(input, catalog);
  if (!snapshot) throw new TypeError('Invalid market snapshot');
  const [, written] = await db.batch([
    db.prepare(`INSERT INTO asset_catalog (id, assets_json) SELECT 1, ?
      WHERE NOT EXISTS (SELECT 1 FROM latest_snapshot WHERE id = 1 AND data_kind = 'market' AND revision >= ?)
      ON CONFLICT(id) DO UPDATE SET assets_json = excluded.assets_json`).bind(catalogJson(catalog), snapshot.revision),
    snapshotWrite(db, snapshot)
  ]);
  return written.meta.changes === 1;
}
