import type { RateDatabase } from './database.ts';
import { isAssetCode, type Asset } from '../domain/catalog.ts';
import { officialPegs, pegPath } from '../domain/pegs.ts';
import { type ReferenceHistory, type ReferenceRange } from '../domain/history.ts';
import { readCatalog } from './rates.ts';
import { type DailyValue } from './reference-archive.ts';
import { shareResponse, restoreResponse, type SharedResponse } from './shared-response.ts';
import { referenceSpan, buildArchivedSeries, referenceTtl } from '../domain/reference-history.ts';
export { referenceSpan, sampleHistory, referenceTtl } from '../domain/reference-history.ts';
const date = (time: number) => new Date(time).toISOString().slice(0,10);

export async function readArchive(db: RateDatabase, assets: string[], range: ReferenceRange, now: number) {
  const requested = referenceSpan(range, now);
  const boundaries = [requested.from, ...officialPegs.flatMap(p => [p.effectiveFrom, ...(p.effectiveTo ? [p.effectiveTo] : [])])
    .filter(day => day >= requested.from && day <= requested.to)];
  const anchors = [...new Set(boundaries.flatMap(day => assets.map(code => pegPath(code, day).anchor)))].filter(code => code !== 'USD');
  const long = range === '5Y' || range === 'Max';
  const table = long ? 'reference_years' : 'reference_months', column = long ? 'year' : 'month', length = long ? 4 : 7;
  const rates = new Map<string, Map<string, number>>();
  const archivedAt = new Map<string, string>();
  let rowsRead = 0;
  if (anchors.length) {
    const result = await db.prepare(`SELECT asset_code,observations_json,fetched_at FROM ${table}
      WHERE asset_code IN (${anchors.map(() => '?').join(',')}) AND ${column} >= ? AND ${column} <= ?`)
      .bind(...anchors, requested.from.slice(0, length), requested.to.slice(0, length)).all<{asset_code:string;observations_json:string;fetched_at:string}>();
    rowsRead = result.meta.rows_read;
    for (const row of result.results) {
      const dates = rates.get(row.asset_code) ?? new Map<string, number>();
      const values = JSON.parse(row.observations_json) as DailyValue[];
      if (!Array.isArray(values) || values.length > 366) throw new Error('Invalid stored archive');
      for (const [day, value] of values) if (day >= requested.from && day <= requested.to) dates.set(day, value);
      rates.set(row.asset_code, dates);
      if (row.fetched_at > (archivedAt.get(row.asset_code) ?? '')) archivedAt.set(row.asset_code, row.fetched_at);
    }
  }
  return { rates, archivedAt, rowsRead };
}

export async function archivedSeries(db: RateDatabase, base: string, target: string, range: ReferenceRange, now: number, archive?: Awaited<ReturnType<typeof readArchive>>) {
  return buildArchivedSeries(base, target, range, now, archive ?? await readArchive(db, [base,target], range, now));
}

const pending = new Map<string, Promise<SharedResponse>>();
export async function referenceHistoryResponse(url: URL, db: RateDatabase | undefined, cache?: Cache, now = Date.now(), admit?: () => Promise<boolean>, compute?: () => Promise<Response>) {
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...(status === 429 ? { 'Retry-After': '60' } : {}) } });
  const params = url.searchParams, base = params.get('base'), target = params.get('target'), range = params.get('range');
  if (url.href.length > 1024 || [...params.keys()].length !== (params.has('archive') ? 4 : 3) || params.has('archive') && params.get('archive') !== '1'
    || [...params.keys()].some(key => !['base','target','range','archive'].includes(key)) || !isAssetCode(base) || !isAssetCode(target)
    || !['7D','1M','1Y','5Y','Max'].includes(range ?? '')) return fail('Invalid base, target or reference range', 400);
  const key = new URL(url.origin + '/_archive/v1/history');
  key.search = new URLSearchParams({ base, target, range: range!, day: date(now) }).toString();
  try { const hit = await cache?.match(key.href); if (hit) return hit; } catch { /* Stored data remains available without edge cache. */ }
  try { if (admit && !await admit()) return fail('Too many history requests', 429); } catch { return fail('History unavailable', 503); }
  if (!db && !compute) return fail('History database unavailable', 503);
  const existing = pending.get(key.href); if (existing) return restoreResponse(await existing);
  const work = (async () => {
    try {
      // Hosts with small request CPU budgets may delegate a cold compatibility computation.
      // Validation, canonical caching and simultaneous-miss coalescing still happen here.
      if (compute) {
        const response = await compute();
        if (response.ok && /\bpublic\b/.test(response.headers.get('Cache-Control') ?? '')) {
          try { await cache?.put(key.href, response.clone()); } catch { /* Keep the delegated result usable. */ }
        }
        return response;
      }
      const catalog: Asset[] = await readCatalog(db!);
      if (![base, target].every(code => catalog.some(a => a.code === code))) return fail('Unsupported asset code', 400);
      const state = await db!.prepare('SELECT revision,last_success_at,imported_months AS months FROM reference_sync WHERE id=1').first<{ revision:number;last_success_at:string|null;months:number }>();
      const { body, rowsRead } = await archivedSeries(db!, base, target, range as ReferenceRange, now);
      const expected = (new Date(now).getUTCFullYear()-1948)*12+new Date(now).getUTCMonth()-5+1;
      body.archive = { complete: (state?.months ?? 0) >= expected, months: state?.months ?? 0, expected };
      const response = Response.json(body, { headers: { 'Cache-Control': `public, max-age=${body.archive.complete && body.series.coverage.available ? referenceTtl : 60}`,
        'X-Noat-History-Source': 'stored', 'X-Noat-History-Revision': String(state?.revision ?? 0), 'Server-Timing': `db;desc="${rowsRead} archive rows read"` } });
      try { await cache?.put(key.href, response.clone()); } catch { /* Valid archive data survives cache failure. */ }
      return response;
    } catch (error) {
      console.warn('Archive read failed:', error instanceof Error ? error.message : 'Unknown error');
      return fail('Stored history unavailable', 503);
    }
  })();
  const shared = work.then(shareResponse);
  pending.set(key.href, shared);
  try { return restoreResponse(await shared); } finally { pending.delete(key.href); }
}
