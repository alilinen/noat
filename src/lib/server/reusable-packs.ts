import type { RateDatabase } from './database.ts';
import { isAssetCode, isRecord } from '../domain/catalog.ts';
import { packPeriod, parseHistoryPack, parseArchiveProgress, type HistoryPack, type PackBatch } from '../domain/history-packs.ts';
import { readCatalog } from './rates.ts';

type StoredPack = { pack: HistoryPack; archive: NonNullable<PackBatch['archive']> };
const pending = new Map<string, Promise<StoredPack>>();
let coldJobs = 0;
const maxColdJobs = 8, maxPendingPacks = 256;
class PackError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
const metadata = new WeakMap<RateDatabase, { until: number; value: Promise<{ codes: Set<string>; archive: StoredPack['archive'] }> }>();
async function archiveMetadata(db: RateDatabase, now: number) {
  const saved = metadata.get(db);
  if (saved && saved.until > now) return saved.value;
  const value = Promise.all([readCatalog(db), db.prepare('SELECT imported_months AS months FROM reference_sync WHERE id=1').first<{ months: number }>()]).then(([catalog, state]) => {
    const expected = (new Date(now).getUTCFullYear() - 1948) * 12 + new Date(now).getUTCMonth() - 5 + 1;
    return { codes: new Set(catalog.map(asset => asset.code)), archive: { complete: (state?.months ?? 0) >= expected, months: state?.months ?? 0, expected } };
  });
  metadata.set(db, { until: now + 60_000, value });
  try { return await value; } catch (error) { metadata.delete(db); throw error; }
}

export async function reusablePacksResponse(url: URL, db: RateDatabase | undefined, cache?: Cache, now = Date.now(), admit?: (cost: number) => Promise<boolean>) {
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
  const p = url.searchParams, period = p.get('period') ?? '', codes = (p.get('symbols') ?? '').split(','), span = packPeriod(period), year = new Date(now).getUTCFullYear();
  if (url.href.length > 4096 || [...p.keys()].length !== 2 || [...p.keys()].some(key => !['period', 'symbols'].includes(key)) || !span
    || span.last > year || (span.month && period > new Date(now).toISOString().slice(0, 7)) || !codes.length || !codes.every(isAssetCode)
    || codes.length > (span.last - span.first > 5 ? 2 : 50) || new Set(codes).size !== codes.length) return fail('Invalid pack request', 400);
  const keys = codes.map(code => new URL(`/_public/history-packs/v2/${code}/${period}`, url.origin).href);
  const packs = new Map<string, StoredPack>();
  const claims: { code: string; key: string; resolve: (value: StoredPack) => void; reject: (error: unknown) => void }[] = [];
  let rowsRead = 0;
  let ownsJob = false;
  try {
    await Promise.all(codes.map(async (code, i) => {
      try {
        const hit = await cache?.match(keys[i]);
        const entry = hit ? await hit.json() : null;
        const pack = isRecord(entry) ? parseHistoryPack(entry.pack) : null;
        const archive = isRecord(entry) ? parseArchiveProgress(entry.archive) : null;
        if (pack?.code === code && pack.period === period && archive) packs.set(code, { pack, archive });
      } catch { /* A corrupt or evicted cache entry is an ordinary miss. */ }
    }));
    const newClaims = codes.filter((code, i) => !packs.has(code) && !pending.has(keys[i])).length;
    if (newClaims) {
      if (coldJobs >= maxColdJobs || pending.size + newClaims > maxPendingPacks) throw new PackError('Too many history requests', 429);
      coldJobs++; ownsJob = true;
    }
    // Claim all misses synchronously. Overlapping batches share individual packs,
    // including requests whose asynchronous cache lookups finish together.
    const waits = codes.flatMap((code, i) => {
      if (packs.has(code)) return [];
      let work = pending.get(keys[i]);
      if (!work) {
        work = new Promise<StoredPack>((resolve, reject) => claims.push({ code, key: keys[i], resolve, reject }));
        pending.set(keys[i], work);
      }
      const wait = work.then(entry => { packs.set(code, entry); });
      void wait.catch(() => {});
      return [wait];
    });
    if (claims.length) {
      const misses = claims.map(claim => claim.code);
      // Conservative work units include index/metadata overhead, not just returned rows.
      const cost = 16 + misses.length * (span.month ? 1 : span.last - span.first + 1) * 4;
      if (admit && !await admit(cost)) throw new PackError('Too many history requests', 429);
      if (!db) throw new PackError('Stored history unavailable', 503);
      const meta = await archiveMetadata(db, now);
      if (!misses.every(code => meta.codes.has(code))) throw new PackError('Unsupported currency', 400);
      const table = span.month ? 'reference_months' : 'reference_years', column = span.month ? 'month' : 'year';
      const rows = await db.prepare(`SELECT asset_code,observations_json,fetched_at FROM ${table} WHERE asset_code IN (${misses.map(() => '?').join(',')}) AND ${column} >= ? AND ${column} <= ? ORDER BY asset_code,${column}`)
        .bind(...misses, span.month ? period : String(span.first), span.month ? period : String(span.last)).all<{ asset_code: string; observations_json: string; fetched_at: string }>();
      rowsRead = rows.meta.rows_read;
      const result = new Map(misses.map(code => [code, { v: 2 as const, code, period, values: [] as [string, number][], fetchedAt: '' }]));
      for (const row of rows.results) {
        const pack = result.get(row.asset_code)!;
        pack.values.push(...JSON.parse(row.observations_json));
        if (row.fetched_at > pack.fetchedAt) pack.fetchedAt = row.fetched_at;
      }
      for (const claim of claims) {
        const pack = result.get(claim.code)!;
        pack.fetchedAt ||= new Date(now).toISOString();
        if (!parseHistoryPack(pack)) throw new Error('Invalid stored pack');
        const entry: StoredPack = { pack, archive: meta.archive };
        try { await cache?.put(claim.key, Response.json(entry, { headers: { 'Cache-Control': `public, max-age=${meta.archive.complete ? 3600 : 60}` } })); } catch {}
        claim.resolve(entry);
      }
    }
    await Promise.all(waits);
    return Response.json({ v: 2, period, packs: codes.map(code => packs.get(code)!.pack), archive: packs.get(codes[0])!.archive }, {
      headers: { 'Cache-Control': `public, max-age=${packs.get(codes[0])!.archive.complete ? 3600 : 60}`, 'Server-Timing': `db;desc="${rowsRead} archive rows read"`, 'X-Noat-History-Source': 'stored-packs' }
    });
  } catch (error) {
    claims.forEach(claim => claim.reject(error));
    return fail(error instanceof PackError ? error.message : 'Stored history unavailable', error instanceof PackError ? error.status : 503);
  } finally { claims.forEach(claim => pending.delete(claim.key)); if (ownsJob) coldJobs--; }
}
