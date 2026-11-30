import type { RateDatabase } from './database.ts';
import { isAssetCode } from '../domain/catalog.ts';
import type { PreviewBatch } from '../domain/history.ts';
import { archivedSeries, readArchive } from './reference-history.ts';
import { readCatalog } from './rates.ts';
import { shareResponse, restoreResponse, type SharedResponse } from './shared-response.ts';

const pending = new Map<string, Promise<SharedResponse>>();
export async function previewsResponse(url: URL, db: RateDatabase | undefined, cache?: Cache, now = Date.now(), admit?: (cost: number) => Promise<boolean>) {
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
  const params = url.searchParams, base = params.get('base'), symbols = params.get('symbols')?.split(',');
  const range = params.get('range') ?? '7D';
  if (!['7D', '1M', '5Y'].includes(range)) return fail('Invalid preview range', 400);
  if (new Set(params.keys()).size !== [...params.keys()].length || url.href.length > 4096 || [...params.keys()].length < 2 || [...params.keys()].length > 3 || [...params.keys()].some(key => !['base','symbols','range'].includes(key))
    || !isAssetCode(base) || !symbols?.length || symbols.length > 50 || !symbols.every(isAssetCode) || new Set(symbols).size !== symbols.length) return fail('Invalid base or symbols (maximum 50)', 400);
  const key = new URL('/_archive/v1/previews', url.origin);
  key.search = new URLSearchParams({ base, range, symbols: [...symbols].sort().join(','), day: new Date(now).toISOString().slice(0,10) }).toString();
  try { const hit = await cache?.match(key.href); if (hit) return hit; } catch { /* Read stored history if cache is unavailable. */ }
  try { if (admit && !await admit(16+(symbols.length+1)*(range==='5Y'?6:2)*8)) return fail('Too many history requests', 429); } catch { return fail('History unavailable', 503); }
  if (!db) return fail('History database unavailable', 503);
  const existing = pending.get(key.href); if (existing) return restoreResponse(await existing);
  const work = (async () => {
    try {
      const known = new Set((await readCatalog(db)).map(a => a.code));
      if (![base,...symbols].every(code => known.has(code))) return fail('Unsupported asset code', 400);
      const archive = await readArchive(db, [base,...symbols], range as PreviewBatch['range'], now);
      const body: PreviewBatch = { schemaVersion: 1, base, range: range as PreviewBatch['range'], generatedAt: new Date(now).toISOString(), series: {} };
      for (const code of symbols) body.series[code] = (await archivedSeries(db, base, code, range as PreviewBatch['range'], now, archive)).body;
      const response = Response.json(body, { headers: { 'Cache-Control': 'public, max-age=3600', 'X-Noat-History-Source': 'stored', 'Server-Timing': `db;desc="${archive.rowsRead} archive rows read"` } });
      try { await cache?.put(key.href, response.clone()); } catch { /* Keep the valid public response. */ }
      return response;
    } catch { return fail('Stored previews unavailable', 503); }
  })();
  const shared = work.then(shareResponse);
  pending.set(key.href, shared);
  try { return restoreResponse(await shared); } finally { pending.delete(key.href); }
}
