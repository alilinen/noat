import type { RateDatabase } from './database.ts';
import { isAssetCode, parseCatalog, type Asset } from '../domain/catalog.ts';
import { buildIntraday, bucketAt, bucketMs, type Checkpoint, type IntradayRange } from '../domain/history.ts';
import { parseSnapshot, type Snapshot } from '../domain/rates.ts';
import { readCatalog } from './rates.ts';

const pending = new Map<string, Promise<{ catalog: Asset[]; checkpoints: Checkpoint[] }>>();
// Immutable public captures only: bound the warm-isolate cache to two windows.
const warm = new Map<string, { expires: number; pack: { catalog: Asset[]; checkpoints: Checkpoint[] } }>();
async function sharedCheckpoints(db: RateDatabase, cache: Cache | undefined, origin: string, range: IntradayRange, now: number) {
  const end = bucketAt(now), start = end - (range === '48H' ? 192 : 96) * bucketMs;
  const key = new URL('/_public/intraday-captures/v1', origin);
  key.search = new URLSearchParams({ end: String(end), range }).toString();
  const saved = warm.get(key.href); if (saved && saved.expires > now) return saved.pack;
  const remember = (pack: { catalog: Asset[]; checkpoints: Checkpoint[] }) => {
    warm.delete(key.href); warm.set(key.href, { expires: now + 300000, pack });
    while (warm.size > 2) warm.delete(warm.keys().next().value!);
    return pack;
  };
  try {
    const hit = await cache?.match(key.href);
    if (hit) return remember(await hit.json() as { catalog: Asset[]; checkpoints: Checkpoint[] });
  } catch { /* Cache failures can still read the stored captures. */ }
  const active = pending.get(key.href); if (active) return active;
  const work = (async () => {
    const catalog = await readCatalog(db);
    const rows = await db.prepare(`SELECT bucket, captured_at AS capturedAt, snapshot_json AS snapshot, catalog_json AS catalog
      FROM intraday_history WHERE bucket >= ? AND bucket <= ? ORDER BY bucket LIMIT 193`).bind(start, end)
      .all<{ bucket: number; capturedAt: string; snapshot: string; catalog: string }>();
    const checkpoints: Checkpoint[] = [];
    for (const row of rows.results) {
      const savedCatalog = parseCatalog(JSON.parse(row.catalog));
      const snapshot = savedCatalog && parseSnapshot(JSON.parse(row.snapshot), savedCatalog);
      if (snapshot) checkpoints.push({ bucket: row.bucket, capturedAt: row.capturedAt, snapshot });
    }
    const pack = { catalog, checkpoints };
    try { await cache?.put(key.href, Response.json(pack, { headers: { 'Cache-Control': 'public, max-age=300' } })); } catch { /* Keep the validated captures. */ }
    return remember(pack);
  })();
  pending.set(key.href, work);
  try { return await work; } finally { pending.delete(key.href); }
}

export async function checkpointHistory(db: RateDatabase, input: Snapshot, catalog: Asset[], captured = Date.now()) {
  const snapshot = parseSnapshot(input, catalog);
  if (!snapshot || !Number.isSafeInteger(captured) || captured < 0) throw new TypeError('Invalid history checkpoint');
  const bucket = bucketAt(captured);
  await db.batch([
    db.prepare(`INSERT INTO intraday_history (bucket, captured_at, snapshot_json, catalog_json) VALUES (?, ?, ?, ?)
      ON CONFLICT(bucket) DO NOTHING`).bind(bucket, new Date(captured).toISOString(), JSON.stringify(snapshot), JSON.stringify(catalog)),
    db.prepare('DELETE FROM intraday_history WHERE bucket < ?').bind(bucket - 192 * bucketMs)
  ]);
}

export async function intradayResponse(url: URL, db: RateDatabase | undefined, cache?: Cache, now = Date.now(), admit?: () => Promise<boolean>, render?: () => Promise<Response>) {
  const failure = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
  const params = url.searchParams;
  const base = params.get('base'), symbols = params.get('symbols')?.split(','), range = params.get('range');
  if (url.href.length > 4096 || [...params.keys()].length !== 3 || !isAssetCode(base) || !symbols?.length || symbols.length > 50
    || !symbols.every(isAssetCode) || new Set(symbols).size !== symbols.length || !['24H','48H'].includes(range ?? '')
    || [...params.keys()].some(key => !['base','symbols','range'].includes(key))) return failure('Invalid base, symbols or intraday range (maximum 50 symbols)', 400);
  const key = new URL(url.origin + '/api/rates/intraday');
  key.search = new URLSearchParams({ base, symbols: [...symbols].sort().join(','), range: range! }).toString();
  try { const hit = await cache?.match(key.href); if (hit) return hit; } catch { /* Cache denial must not prevent a public read. */ }
  // Cold capture validation can exceed a public Free Worker's CPU allowance.
  // The existing ingest object owns that work; edge hits bypass it entirely.
  if (render) {
    try {
      const response = await render();
      if (response.ok) { try { await cache?.put(key.href, response.clone()); } catch {} }
      return response;
    } catch { return failure('Intraday history unavailable', 503); }
  }
  try { if (admit && !await admit()) return failure('Too many history requests', 429); }
  catch { return failure('Intraday history unavailable', 503); }
  if (!db) return failure('Intraday history unavailable', 503);
  try {
    const { catalog, checkpoints } = await sharedCheckpoints(db, cache, url.origin, range as IntradayRange, now);
    const known = new Set(catalog.map(a => a.code));
    if (![base, ...symbols].every(code => known.has(code))) return failure('Unsupported asset code', 400);
    const response = Response.json(buildIntraday(checkpoints, base, symbols, range as IntradayRange, now), { headers: { 'Cache-Control': 'public, max-age=300' } });
    try { await cache?.put(key.href, response.clone()); } catch { /* Keep the validated response when cache storage is unavailable. */ }
    return response;
  } catch { return failure('Intraday history unavailable', 503); }
}
