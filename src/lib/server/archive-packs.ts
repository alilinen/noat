import type { RateDatabase } from './database.ts';
import { isAssetCode } from '../domain/catalog.ts';
import { officialPegs, pegPath } from '../domain/pegs.ts';
import { referenceSpan } from '../domain/reference-history.ts';
import type { ReferenceRange } from '../domain/history.ts';
import { readCatalog } from './rates.ts';
import { restoreResponse, shareResponse, type SharedResponse } from './shared-response.ts';

const pending = new Map<string, Promise<SharedResponse>>();
export async function archivePacksResponse(url: URL, db: RateDatabase | undefined, cache?: Cache, now = Date.now(), admit?: (cost: number) => Promise<boolean>) {
  const fail = (message: string, status: number) => Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  const p = url.searchParams, base = p.get('base'), range = p.get('range') ?? '7D';
  const preview = p.has('symbols'), targets = preview ? p.get('symbols')!.split(',') : [p.get('target')!];
  if (url.href.length > 4096 || [...p.keys()].length !== 3 || [...p.keys()].some(k => !['base','range',preview ? 'symbols' : 'target'].includes(k))
    || !isAssetCode(base) || !targets.length || targets.length > 50 || !targets.every(isAssetCode) || new Set(targets).size !== targets.length
    || !(preview ? ['7D','1M','5Y'] : ['7D','1M','1Y','5Y','Max']).includes(range)) return fail('Invalid archive request', 400);
  const key = new URL('/_public/archive-packs/v1', url.origin);
  key.search = new URLSearchParams({ base, range, targets: [...targets].sort().join(','), preview: String(preview), day: new Date(now).toISOString().slice(0,10) }).toString();
  try { const hit = await cache?.match(key.href); if (hit) return hit; } catch {}
  const active = pending.get(key.href); if (active) return restoreResponse(await active);
  const work = (async () => {
    try {
      const span = referenceSpan(range as ReferenceRange, now);
      const periods = range === '5Y' || range === 'Max' ? Number(span.to.slice(0,4))-Number(span.from.slice(0,4))+1 : 13;
      if (admit && !await admit(16+(targets.length+1)*periods*8)) return fail('Too many history requests', 429);
      if (!db) return fail('History unavailable', 503);
      const known = new Set((await readCatalog(db)).map(a => a.code));
      if (![base,...targets].every(code => known.has(code))) return fail('Unsupported currency', 400);
      const requested = referenceSpan(range as ReferenceRange, now);
      const boundaries = [requested.from, ...officialPegs.flatMap(rule => [rule.effectiveFrom, ...(rule.effectiveTo ? [rule.effectiveTo] : [])]).filter(at => at >= requested.from && at <= requested.to)];
      const anchors = [...new Set(boundaries.flatMap(at => [base,...targets].map(code => pegPath(code, at).anchor)))].filter(code => code !== 'USD');
      const long = range === '5Y' || range === 'Max', column = long ? 'year' : 'month', table = long ? 'reference_years' : 'reference_months', length = long ? 4 : 7;
      const rows = anchors.length ? await db.prepare(`SELECT asset_code,observations_json,fetched_at FROM ${table} WHERE asset_code IN (${anchors.map(() => '?').join(',')}) AND ${column} >= ? AND ${column} <= ? LIMIT 2000`)
        .bind(...anchors, requested.from.slice(0,length), requested.to.slice(0,length)).all<{asset_code:string;observations_json:string;fetched_at:string}>() : { results: [], meta: { rows_read: 0 } };
      const state = await db.prepare('SELECT imported_months AS months FROM reference_sync WHERE id=1').first<{months:number}>();
      const expected = (new Date(now).getUTCFullYear()-1948)*12+new Date(now).getUTCMonth()-5+1;
      const body = { v: 1, base, targets, range, preview, generatedAt: new Date(now).toISOString(), rowsRead: rows.meta.rows_read,
        rows: rows.results.map(row => [row.asset_code,row.observations_json,row.fetched_at]), archive: { complete: (state?.months ?? 0) >= expected, months: state?.months ?? 0, expected } };
      const response = Response.json(body, { headers: { 'Cache-Control': `public, max-age=${body.archive.complete ? 3600 : 60}`, 'X-Noat-History-Source': 'stored', 'Server-Timing': `db;desc="${rows.meta.rows_read} archive rows read"` } });
      try { await cache?.put(key.href, response.clone()); } catch {}
      return response;
    } catch { return fail('Stored archive unavailable', 503); }
  })().then(shareResponse);
  pending.set(key.href, work);
  try { return restoreResponse(await work); } finally { pending.delete(key.href); }
}
