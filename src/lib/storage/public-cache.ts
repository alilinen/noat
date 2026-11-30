import { get, update } from 'idb-keyval';
import { isRecord, parseCatalog, type Asset } from '../domain/catalog.ts';
import { parseSnapshot, type Snapshot } from '../domain/rates.ts';
import { publicRecords } from './public-records.ts';

export const marketCacheKey = 'noat-public-market-v1';
const historyKey = 'noat-public-history-v1';
const maxHistoryEntries = 24;
// A full 50-symbol, 193-capture batch includes both quote legs at every point.
const maxHistoryEntryBytes = 16 * 1024 * 1024;
const maxHistoryBytes = 48 * 1024 * 1024;
export interface MarketCache { schemaVersion: 1; catalog: Asset[]; snapshot: Snapshot }
export function parseMarketCache(value: unknown, allowFixtures = false): MarketCache | null {
  if (!isRecord(value) || value.schemaVersion !== 1) return null;
  const catalog = parseCatalog(value.catalog);
  const snapshot = catalog?.length ? parseSnapshot(value.snapshot, catalog, allowFixtures) : null;
  return catalog && snapshot ? { schemaVersion: 1, catalog, snapshot } : null;
}
export function selectSnapshot(current: Snapshot | null, next: Snapshot): Snapshot {
  if (!current || (current.dataKind === 'fixture' && next.dataKind === 'market')) return next;
  return next.dataKind === current.dataKind && next.revision > current.revision ? next : current;
}
export async function readMarketCache(allowFixtures = false) {
  const value: unknown = await get(marketCacheKey);
  if (value === undefined) return null;
  const parsed = parseMarketCache(value, allowFixtures);
  if (!parsed) throw new Error('Saved rates could not be read. This visit can still use online rates.');
  return parsed;
}
export async function saveMarketCache(record: MarketCache, allowFixtures = false) {
  if (!parseMarketCache(record, allowFixtures)) throw new Error('Invalid public rates');
  const plain: MarketCache = JSON.parse(JSON.stringify(record));
  await update(marketCacheKey, (previous: unknown) => {
    // Preserve a future app version's data rather than silently downgrading its schema.
    if (isRecord(previous) && typeof previous.schemaVersion === 'number' && previous.schemaVersion > 1) throw new Error('Newer saved rates');
    const saved = parseMarketCache(previous, allowFixtures);
    return saved && selectSnapshot(saved.snapshot, record.snapshot) === saved.snapshot ? saved : plain;
  });
}

export function historyCacheKey(request: string): string {
  const url = new URL(request, 'https://noat.invalid');
  if (url.origin !== 'https://noat.invalid' || !/^\/api\/rates\/(?:intraday|history|previews)$/.test(url.pathname)) throw new Error('Only public history can be cached');
  url.searchParams.sort();
  return url.pathname + url.search;
}
export interface CachedHistory<T> { data: T; fetchedAt: number; stale: boolean }
const history = publicRecords({ name: 'history', legacyKey: historyKey, maxEntries: maxHistoryEntries, maxBytes: maxHistoryBytes,
  maxEntryBytes: maxHistoryEntryBytes, validKey: key => historyCacheKey(key) === key,
  legacy(value) {
    if (value === undefined) return [];
    if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.entries) || Object.keys(value.entries).length > maxHistoryEntries) throw new Error('Invalid saved history');
    return Object.entries(value.entries).map(([key, entry]) => {
      if (!isRecord(entry)) throw new Error('Invalid saved history');
      return { key, data: entry.data, fetchedAt: entry.fetchedAt as number, revision: entry.fetchedAt as number };
    });
  }
});
// Consumers supply their endpoint's validator; offline callers may still show stale, dated history.
export async function readHistoryCache<T>(request: string, parse: (value: unknown) => T | null, maxAge: number, now = Date.now()): Promise<CachedHistory<T> | null> {
  const [entry] = await history.read([historyCacheKey(request)]);
  if (!entry) return null;
  const data = parse(entry.data);
  if (data === null) throw new Error('Invalid saved history');
  return { data, fetchedAt: entry.fetchedAt, stale: now - entry.fetchedAt > maxAge };
}
export async function saveHistoryCache<T>(request: string, data: T, parse: (value: unknown) => T | null, fetchedAt = Date.now()) {
  const key = historyCacheKey(request);
  const validated = parse(data);
  if (validated === null || !Number.isFinite(fetchedAt) || fetchedAt < 0) throw new Error('Invalid public history');
  await history.save([{ key, data: validated, fetchedAt, revision: fetchedAt }]);
}
