import type { RateDatabase } from '../database.ts';
import { INDEX_PERIODS, indexPeriodStart, type IndexCurrencySummary, type IndexHistory, type IndexPeriod, type IndexPoint, type IndexSummary } from '../../domain/indices.ts';

export interface StoredIndex { code: string; name: string; flag: string; key: string; points: IndexPoint[] }
export interface IndexDataset { fetchedAt: string; series: StoredIndex[] }
export interface IndexState { revision: number; fetched_at: string | null; next_attempt: number; lease_until: number; lease_owner: string | null; failures: number }
export const state = (db: RateDatabase) => db.prepare('SELECT * FROM indices_sync WHERE id=1').first<IndexState>();
export async function readDataset(db: RateDatabase): Promise<IndexDataset | null> {
  const saved = await state(db);
  if (!saved?.fetched_at) return null;
  const assets = await db.prepare('SELECT code, name, flag, series_key FROM indices_assets ORDER BY code').all<{ code: string; name: string; flag: string; series_key: string }>();
  const years = await db.prepare('SELECT code, points_json FROM indices_years ORDER BY code, year').all<{ code: string; points_json: string }>();
  const points = new Map<string, IndexPoint[]>();
  for (const year of years.results) points.set(year.code, [...(points.get(year.code) ?? []), ...JSON.parse(year.points_json)]);
  return { fetchedAt: saved.fetched_at, series: assets.results.map(asset => ({ code: asset.code, name: asset.name, flag: asset.flag, key: asset.series_key, points: points.get(asset.code) ?? [] })) };
}
function sample(points: IndexPoint[]): IndexPoint[] {
  if (points.length <= 40) return points;
  // Keep period endpoints and evenly spaced authentic observations. No interpolation.
  return Array.from({ length: 40 }, (_, i) => points[Math.round(i * (points.length - 1) / 39)]);
}
export function summarize(dataset: IndexDataset, period: IndexPeriod): IndexSummary {
  const latestDate = dataset.series.reduce((date, series) => series.points.at(-1)?.[0]! > date ? series.points.at(-1)![0] : date, '');
  const start = indexPeriodStart(latestDate, period);
  const currentAfter = new Date(Date.parse(latestDate) - 45 * 86400_000).toISOString().slice(0, 10);
  const currencies: IndexCurrencySummary[] = dataset.series.flatMap(series => {
    const last = series.points.at(-1);
    if (!last || last[0] < currentAfter) return [];
    const points = series.points.filter(point => point[0] >= start);
    const comparable = points.length > 1;
    const change = comparable ? (points.at(-1)![1] / points[0][1] - 1) * 100 : null;
    return [{ code: series.code, name: series.name, flag: series.flag, key: series.key,
      date: last[0], value: last[1], change: change !== null && Number.isFinite(change) ? change : null,
      low: points.length ? Math.min(...points.map(point => point[1])) : null,
      high: points.length ? Math.max(...points.map(point => point[1])) : null, spark: sample(points) }];
  });
  return { schemaVersion: 1, source: 'ECB', base: '1999 Q1 = 100', fetchedAt: dataset.fetchedAt, latestDate, period, currencies };
}
export async function writeDataset(db: RateDatabase, dataset: IndexDataset, leaseOwner?: string, now = Date.now()) {
  // Daily writes touch only changed annual packs. Materialized summaries bound every list read to one row.
  const old = await db.prepare('SELECT code, year, points_json FROM indices_years').all<{ code: string; year: string; points_json: string }>();
  const existing = new Map(old.results.map(row => [`${row.code}:${row.year}`, row.points_json]));
  const writes = [];
  for (const series of dataset.series) {
    writes.push(db.prepare('INSERT INTO indices_assets(code,name,flag,series_key) VALUES(?,?,?,?) ON CONFLICT(code) DO UPDATE SET name=excluded.name, flag=excluded.flag, series_key=excluded.series_key').bind(series.code, series.name, series.flag, series.key));
    const packs = new Map<string, IndexPoint[]>();
    for (const point of series.points) { const year = point[0].slice(0, 4); if (!packs.has(year)) packs.set(year, []); packs.get(year)!.push(point); }
    for (const [year, points] of packs) {
      const key = `${series.code}:${year}`, json = JSON.stringify(points);
      if (existing.get(key) !== json) writes.push(db.prepare('INSERT INTO indices_years(code,year,points_json,fetched_at) VALUES(?,?,?,?) ON CONFLICT(code,year) DO UPDATE SET points_json=excluded.points_json, fetched_at=excluded.fetched_at').bind(series.code, year, json, dataset.fetchedAt));
      existing.delete(key);
    }
  }
  for (const key of existing.keys()) { const [code, year] = key.split(':'); writes.push(db.prepare('DELETE FROM indices_years WHERE code=? AND year=?').bind(code, year)); }
  for (const period of INDEX_PERIODS) writes.push(db.prepare('INSERT INTO indices_summaries(period,payload_json) VALUES(?,?) ON CONFLICT(period) DO UPDATE SET payload_json=excluded.payload_json').bind(period, JSON.stringify(summarize(dataset, period))));
  // The caller owns a three-minute cross-process lease; stale owners never replace newer data.
  if (leaseOwner) {
    const owned = await state(db);
    if (owned?.lease_owner !== leaseOwner || owned.lease_until <= now) throw new Error('Index update lease expired');
  }
  writes.push(db.prepare('UPDATE indices_sync SET revision=revision+1, fetched_at=?, failures=0, next_attempt=?, lease_until=0, lease_owner=NULL WHERE id=1').bind(dataset.fetchedAt, now + 3600_000));
  await db.batch(writes);
}
export async function readSummary(db: RateDatabase, period: IndexPeriod): Promise<IndexSummary | null> {
  const row = await db.prepare('SELECT payload_json FROM indices_summaries WHERE period=?').bind(period).first<{ payload_json: string }>();
  return row ? JSON.parse(row.payload_json) : null;
}
export async function readHistory(db: RateDatabase, period: IndexPeriod, codes: string[]): Promise<IndexHistory | null> {
  const summary = await readSummary(db, period);
  if (!summary || codes.some(code => !summary.currencies.some(currency => currency.code === code))) return null;
  const start = indexPeriodStart(summary.latestDate, period);
  const rows = await db.prepare(`SELECT code, points_json FROM indices_years WHERE code IN (${codes.map(() => '?').join(',')}) AND year>=? AND year<=? ORDER BY code, year`)
    .bind(...codes, start.slice(0, 4), summary.latestDate.slice(0, 4)).all<{ code: string; points_json: string }>();
  const grouped = new Map(codes.map(code => [code, [] as IndexPoint[]]));
  for (const row of rows.results) grouped.get(row.code)!.push(...(JSON.parse(row.points_json) as IndexPoint[]).filter(point => point[0] >= start && point[0] <= summary.latestDate));
  return { schemaVersion: 1, source: 'ECB', base: '1999 Q1 = 100', fetchedAt: summary.fetchedAt, latestDate: summary.latestDate, period,
    series: codes.map(code => ({ code, points: grouped.get(code)! })) };
}
