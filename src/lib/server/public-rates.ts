import type { RateDatabase } from './database.ts';
import { readPublishedRates } from './rates.ts';
import { shareResponse, restoreResponse, type SharedResponse } from './shared-response.ts';

const pending = new Map<string, Promise<SharedResponse>>();
export async function publicRatesResponse(url: URL, db: RateDatabase | undefined, view: 'catalog' | 'latest' | 'bootstrap', allowFixtures = false, cache?: Cache, now = Date.now()) {
  const noStore = { 'Cache-Control': 'no-store' };
  if (url.search || url.href.length > 2048) {
    return Response.json({ error: 'This endpoint takes no parameters' }, { status: 400, headers: noStore });
  }
  const key = new URL('/_public/bootstrap/v1', url.origin);
  key.search = new URLSearchParams({ minute: String(Math.floor(now / 60000)), fixtures: String(allowFixtures) }).toString();
  const savedKey = new URL('/_public/bootstrap/last-valid-v1', url.origin);
  savedKey.searchParams.set('fixtures', String(allowFixtures));
  if (view === 'bootstrap') {
    try {
      const hit = await cache?.match(key.href);
      // Cache implementations can return immutable headers. Delivery adapters
      // must be able to add their transport metadata on every response path.
      if (hit) return new Response(hit.body, hit);
    } catch { /* A cache failure can still read the saved rates. */ }
    const active = pending.get(key.href); if (active) return restoreResponse(await active);
  }
  const work = (async () => {
  if (db) {
    try {
      const data = await readPublishedRates(db, allowFixtures);
      if (data) {
        const body = view === 'bootstrap' ? { schemaVersion: 1, catalog: data.catalog, snapshot: data.snapshot } : view === 'latest' ? data.snapshot : { schemaVersion: 1, assets: data.catalog };
        // Cache validated public responses; private data is never stored here.
        const response = Response.json(body, { headers: data.snapshot.dataKind === 'market' ? { 'Cache-Control': `public, max-age=${view === 'bootstrap' ? 60 : 15}` } : noStore });
        if (view === 'bootstrap' && data.snapshot.dataKind === 'market') {
          try {
            const saved = response.clone();
            saved.headers.set('Cache-Control', 'public, max-age=86400');
            await Promise.all([cache?.put(key.href, response.clone()), cache?.put(savedKey.href, saved)]);
          } catch { /* Keep the valid public response. */ }
        }
        return response;
      }
    } catch {
      // The next read can recover from an unavailable or unmigrated rate database.
    }
  }
  if (view === 'bootstrap') {
    try {
      const saved = await cache?.match(savedKey.href);
      if (saved) {
        const headers = new Headers(saved.headers);
        headers.set('Cache-Control', 'public, max-age=15');
        headers.set('X-Noat-Stale', 'true');
        // Keep the original observation/publication times. This is never a fresh confirmation.
        return new Response(saved.body, { headers });
      }
    } catch { /* No usable shared snapshot; the browser can still use its own saved copy. */ }
  }
  return Response.json({ error: view === 'latest' ? 'Rates unavailable' : 'Catalog unavailable' }, { status: 503, headers: noStore });
  })();
  if (view !== 'bootstrap') return work;
  const shared = work.then(shareResponse);
  pending.set(key.href, shared);
  try { return restoreResponse(await shared); } finally { pending.delete(key.href); }
}
