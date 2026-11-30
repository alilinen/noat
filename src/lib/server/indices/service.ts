import type { RateDatabase } from '../database.ts';
import { responseCache } from '../node/response-cache.ts';
import { shareResponse, restoreResponse, type SharedResponse } from '../shared-response.ts';
import { isIndexPeriod } from '../../domain/indices.ts';
import { readDataset, readHistory, readSummary, state, writeDataset, type IndexDataset } from './store.ts';
import { fetchIndexSlice, mergeIndexSlice } from './provider.ts';

const services = new WeakMap<RateDatabase, { seed?: Promise<void>; work?: Promise<void>; cache: Cache; pending: Map<string, Promise<SharedResponse>> }>();
const INDEX_CACHE_CONTROL = 'public, max-age=300';
function service(db: RateDatabase) {
  let current = services.get(db);
  if (!current) { current = { cache: responseCache(8 * 1024 * 1024, 64), pending: new Map() }; services.set(db, current); }
  return current;
}
export function ensureIndices(db: RateDatabase): Promise<void> {
  const current = service(db);
  return current.seed ??= (async () => {
    if ((await state(db))?.fetched_at) return;
    const { default: seed } = await import('./seed.json', { with: { type: 'json' } });
    const dataset: IndexDataset = { fetchedAt: seed.fetchedAt, series: seed.series.map(series => ({ code: series.code, name: series.name, flag: series.flag, key: series.key,
      points: series.values.map((value, i) => [seed.dates[i], value]) })) };
    // This branch runs only for an empty database, never replaces collected history.
    if (!(await state(db))?.fetched_at) {
      await writeDataset(db, dataset);
      await db.prepare('UPDATE indices_sync SET next_attempt=0 WHERE id=1').run();
    }
  })().catch(error => { current.seed = undefined; throw error; });
}
export function nextIndexPublication(now: number) {
  const next = new Date(now); next.setUTCHours(17, 15, 0, 0);
  if (next.getTime() <= now) next.setUTCDate(next.getUTCDate() + 1);
  while (next.getUTCDay() === 0 || next.getUTCDay() === 6) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime();
}
export function refreshIndices(db: RateDatabase, now = Date.now(), request: typeof fetch = fetch): Promise<void> {
  const current = service(db);
  const started = Date.now();
  return current.work ??= (async () => {
    await ensureIndices(db);
    const saved = await state(db);
    if (!saved || saved.next_attempt > now || saved.lease_until > now) return;
    // A recent successful fetch before today's release should wait for that release.
    const nextAfterFetch = nextIndexPublication(Date.parse(saved.fetched_at!));
    if (nextAfterFetch > now && !saved.failures) {
      await db.prepare('UPDATE indices_sync SET next_attempt=? WHERE id=1').bind(nextAfterFetch).run(); return;
    }
    const owner = crypto.randomUUID();
    const claimed = await db.prepare('UPDATE indices_sync SET lease_owner=?, lease_until=? WHERE id=1 AND lease_until<=? AND next_attempt<=?').bind(owner, now + 180_000, now, now).run();
    if (!claimed.meta.changes) return;
    try {
      let dataset = (await readDataset(db))!;
      const end = new Date(now).toISOString().slice(0, 10);
      const start = new Date(now - 45 * 86400_000).toISOString().slice(0, 10);
      dataset = mergeIndexSlice(dataset, await fetchIndexSlice(start, end, request), new Date(now).toISOString());
      // Reconcile one historical month each day so revisions and withdrawals are repaired.
      // The last six years are checked in a bounded cycle, without re-downloading all history daily.
      const cycle = Math.floor(now / 86400_000) % 72;
      const month = new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() - cycle - 1, 1));
      const monthEnd = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
      try { dataset = mergeIndexSlice(dataset, await fetchIndexSlice(month.toISOString().slice(0, 10), monthEnd.toISOString().slice(0, 10), request), dataset.fetchedAt); }
      catch { /* Keep the successful daily update; the rotating archive reconciliation can retry later. */ }
      await writeDataset(db, dataset, owner, now + Date.now() - started);
      await db.prepare('UPDATE indices_sync SET next_attempt=? WHERE id=1').bind(nextIndexPublication(now)).run();
      current.cache = responseCache(8 * 1024 * 1024, 64);
    } catch (error) {
      await db.prepare('UPDATE indices_sync SET failures=failures+1, next_attempt=?, lease_owner=NULL, lease_until=0 WHERE id=1 AND lease_owner=?')
        .bind(now + Math.min(6 * 3600_000, 900_000 * 2 ** Math.min(saved.failures, 5)), owner).run();
      throw error;
    }
  })().finally(() => current.work = undefined);
}
export async function indexResponse(url: URL, db: RateDatabase, view: 'summary' | 'history', options: { initialize?: boolean; cache?: Cache } = {}) {
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
  const params = url.searchParams, period = params.get('period') ?? '1M';
  const allowed = view === 'summary' ? ['period'] : ['period', 'codes'];
  if (url.href.length > 1024 || [...params.keys()].some(key => !allowed.includes(key) || params.getAll(key).length !== 1) || !isIndexPeriod(period)) return fail('Invalid index period');
  const rawCodes = params.get('codes') ?? '';
  const codes = rawCodes.split(',');
  if (view === 'history' && (codes.length > 8 || !codes.every(code => /^[A-Z]{3}$/.test(code)) || new Set(codes).size !== codes.length)) return fail('Choose one to eight currencies');
  codes.sort();
  const current = service(db), key = new URL(`/indices/${view}/${period}/${view === 'history' ? codes.join(',') : ''}`, 'https://noat.internal').href;
  const cache = options.cache ?? current.cache;
  let hit: Response | undefined;
  try { hit = await cache.match(key); } catch { /* Stored public data remains readable if the cache fails. */ }
  if (hit) {
    // A cache adapter may apply a longer default TTL to a stored response.
    // Preserve the API's freshness policy without refetching its stored data.
    const response = new Response(hit.body, hit);
    response.headers.set('Cache-Control', INDEX_CACHE_CONTROL);
    return response;
  }
  const running = current.pending.get(key); if (running) return restoreResponse(await running);
  if (current.pending.size >= 8) return fail('Try again shortly', 503);
  const work = (async () => {
    try {
      if (options.initialize !== false) await ensureIndices(db);
      const data = view === 'summary' ? await readSummary(db, period) : await readHistory(db, period, codes);
      if (!data) return fail('Indices unavailable', 404);
      const response = Response.json(data, { headers: { 'Cache-Control': INDEX_CACHE_CONTROL, 'X-Content-Type-Options': 'nosniff' } });
      try { await cache.put(key, response.clone()); } catch { /* A cache failure must not discard valid stored data. */ }
      return response;
    } catch { return fail('Indices unavailable', 503); }
  })().then(shareResponse);
  current.pending.set(key, work);
  try { return restoreResponse(await work); } finally { current.pending.delete(key); }
}
