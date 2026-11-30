import test from 'node:test';
import assert from 'node:assert/strict';
import { SqliteDatabase } from '../src/lib/server/node/database.ts';
import { indexPeriodStart, parseIndexHistory, parseIndexSummary } from '../src/lib/domain/indices.ts';
import { ensureIndices, indexResponse, nextIndexPublication, refreshIndices } from '../src/lib/server/indices/service.ts';
import { fetchIndexSlice, mergeIndexSlice, parseIndexCsv } from '../src/lib/server/indices/provider.ts';
import { readDataset, readHistory, readSummary, state, writeDataset, type IndexDataset } from '../src/lib/server/indices/store.ts';
import { requestScope } from '../src/lib/server/request-policy.ts';

function database(t: { after(fn: () => void): void }) {
  const db = new SqliteDatabase(':memory:'); db.migrate(); t.after(() => db.close()); return db;
}
const csvHeader = 'KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE,OBS_STATUS,UNIT_INDEX_BASE,UNIT,TITLE';
const csvRow = (code: string, date: string, value: number | null) => `EXR.D.E03.${code}.EN00.A,D,E03,${code},EN00,A,${date},${value ?? ''},${value === null ? 'M' : 'A'},99Q1=100,POINTS,"An index, with a comma"`;
const small: IndexDataset = { fetchedAt: '2026-11-26T18:00:00Z', series: [{ code: 'GBP', name: 'Pound sterling', flag: 'GB', key: 'EXR.D.E03.GBP.EN00.A',
  points: [['2026-10-26', 100], ['2026-11-24', 101], ['2026-11-25', 102], ['2026-11-26', 103]] }] };

test('ECB requests reject redirects without following an unexpected destination', async () => {
  let requests = 0;
  const request: typeof fetch = async (url, init) => {
    requests++;
    assert.equal(new URL(String(url)).origin, 'https://data-api.ecb.europa.eu');
    assert.equal(init?.redirect, 'manual');
    return new Response('Redirect', { status: 302, headers: { Location: 'https://unexpected.invalid/' } });
  };
  await assert.rejects(fetchIndexSlice('2026-11-24', '2026-11-26', request), /ECB request unavailable/);
  assert.equal(requests, 1);
});

test('year packs and materialized summaries preserve all verified values while serving only requested history', async t => {
  const db = database(t);
  await Promise.all(Array.from({ length: 20 }, () => ensureIndices(db)));
  assert.equal((await state(db))?.revision, 1, 'concurrent first visits initialize once');
  const summary = await readSummary(db, '1M');
  assert(summary); assert.equal(summary.currencies.length, 40); assert.equal(summary.latestDate, '2026-11-26');
  assert(parseIndexSummary(summary, '1M'));
  const gbp = summary.currencies.find(row => row.code === 'GBP')!;
  assert.equal(gbp.value, 90.1029); assert.equal(gbp.spark.at(-1)?.[1], gbp.value);
  assert(summary.currencies.every(row => row.spark.length <= 40));
  const fiveYear = await readSummary(db, '5Y'); assert(parseIndexSummary(fiveYear, '5Y'));
  const history = await readHistory(db, '5Y', ['USD', 'GBP']); assert(history);
  assert(parseIndexHistory(history, '5Y', ['GBP', 'USD']));
  assert.equal(history.series.length, 2); assert.equal(history.series[0].points.length, 1281);
  assert.equal(await readHistory(db, '1M', ['ZZZ']), null);
  const short = await readHistory(db, '1M', ['GBP']); assert(short);
  assert(short.series[0].points.length < 30);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM indices_years').first<{ n: number }>())?.n, 240);
  const original = await readDataset(db); assert(original);
  assert.equal(original.series.reduce((count, series) => count + series.points.length, 0), 51240);
  assert(JSON.stringify(summary).length < 40_000, 'the first list response never carries full history');
  assert(JSON.stringify(short).length < 1_500, 'initial selected history is compact');
});

test('public index reads reject unbounded requests, coalesce safely, and never contact the provider', async t => {
  const db = database(t); const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let fetched = 0; globalThis.fetch = async () => { fetched++; throw new Error('No visitor provider calls'); };
  const results = await Promise.all(Array.from({ length: 12 }, () => indexResponse(new URL('https://noat.test/api/indices/summary?period=1M'), db, 'summary')));
  assert(results.every(result => result.status === 200));
  assert.equal(new Set(await Promise.all(results.map(result => result.text()))).size, 1);
  assert.equal(fetched, 0);
  for (const query of ['?period=24H', '?period=1M&period=5Y', '?period=1M&secret=value']) {
    assert.equal((await indexResponse(new URL('https://noat.test/api/indices/summary' + query), db, 'summary')).status, 400);
  }
  for (const codes of ['', 'USD,USD', 'USD,GBP,EUR,JPY,CHF,CAD,AUD,SEK,NOK', 'usd', 'USD OR 1=1']) {
    assert.equal((await indexResponse(new URL('https://noat.test/api/indices/history?codes=' + encodeURIComponent(codes)), db, 'history')).status, 400);
  }
  const unknown = await indexResponse(new URL('https://noat.test/api/indices/history?codes=ZZZ'), db, 'history'); assert.equal(unknown.status, 404);
  const result = await indexResponse(new URL('https://noat.test/api/indices/history?period=1M&codes=GBP,USD'), db, 'history');
  assert.equal(result.headers.get('Cache-Control'), 'public, max-age=300');
  assert(parseIndexHistory(await result.json(), '1M', ['GBP', 'USD']));
  assert.equal(requestScope('/api/indices/summary'), 'history');
  assert.equal(requestScope('/api/indices/history'), 'history');
});

test('read-only hosts never initialize or mutate storage from a visitor request', async t => {
  const db = database(t);
  const response = await indexResponse(new URL('https://noat.test/api/indices/summary?period=1M'), db, 'summary', { initialize: false });
  assert.equal(response.status, 404);
  assert.equal((await state(db))?.revision, 0);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM indices_years').first<{ n: number }>())?.n, 0);
});

test('cached indices retain their five-minute browser policy when the cache adds a longer default', async t => {
  const db = database(t);
  const stored = Response.json({ fetchedAt: small.fetchedAt }, { headers: { 'Cache-Control': 'public, max-age=14400', Age: '12' } });
  const cache = { match: async () => stored.clone() } as unknown as Cache;
  for (const view of ['summary', 'history'] as const) {
    const response = await indexResponse(new URL(`https://noat.test/api/indices/${view}?period=1M&${view === 'history' ? 'codes=GBP' : ''}`), db, view, { cache, initialize: false });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
    assert.equal(response.headers.get('Age'), '12');
    assert.deepEqual(await response.json(), { fetchedAt: small.fetchedAt });
  }
  assert.equal((await state(db))?.revision, 0, 'a cache hit does not initialize or refresh storage');
});

test('strict ECB parsing handles quoted fields, revisions, explicit missing and withdrawn observations', async t => {
  const csv = [csvHeader, csvRow('GBP', '2026-11-24', 105), csvRow('GBP', '2026-11-25', null)].join('\r\n');
  const slice = parseIndexCsv(csv, '2026-11-24', '2026-11-26');
  const merged = mergeIndexSlice(small, slice, '2026-11-27T18:00:00Z');
  assert.deepEqual(merged.series[0].points, [['2026-10-26', 100], ['2026-11-24', 105]]);
  const db = database(t); await writeDataset(db, small); await writeDataset(db, merged);
  const read = await readDataset(db); assert.deepEqual(read?.series[0].points, merged.series[0].points);
  const summary = await readSummary(db, '1M'); assert.equal(summary?.currencies[0].date, '2026-11-24');
  for (const invalid of [csv.replace('99Q1=100', '2020=100'), csv.replace('POINTS', 'USD'), csv.replace('2026-11-24,105', '2026-11-24,NaN'), csv + '\n' + csvRow('GBP', '2026-11-24', 105)]) {
    assert.throws(() => parseIndexCsv(invalid, '2026-11-24', '2026-11-26'));
  }
  assert.throws(() => parseIndexCsv(csv, '2026-11-25', '2026-11-26'));
});

test('daily refresh persists before serving, limits retries, and keeps saved history on failure', async t => {
  const db = database(t); await writeDataset(db, small, undefined, Date.parse('2026-11-26T18:00:00Z'));
  const now = Date.parse('2026-11-27T18:00:00Z'); let calls = 0;
  const request: typeof fetch = async url => {
    calls++; const parsed = new URL(String(url));
    if (parsed.searchParams.get('endPeriod') === '2026-11-27') return new Response([csvHeader, csvRow('GBP', '2026-11-26', 104), csvRow('GBP', '2026-11-27', 106)].join('\n'));
    throw new Error('The archive is temporarily down');
  };
  await Promise.all([refreshIndices(db, now, request), refreshIndices(db, now, request)]);
  assert.equal(calls, 2, 'one shared daily call and one bounded reconciliation call');
  assert.equal((await readSummary(db, '1M'))?.currencies[0].value, 106);
  assert.equal((await readSummary(db, '1M'))?.fetchedAt, new Date(now).toISOString());
  await refreshIndices(db, now + 60_000, request); assert.equal(calls, 2, 'no provider request on minute ticks');
  const next = (await state(db))!.next_attempt;
  assert.equal(new Date(next).toISOString(), '2026-11-30T17:15:00.000Z', 'skip weekends');
  await assert.rejects(refreshIndices(db, next + 1000, async () => { calls++; throw new Error('offline'); }));
  assert.equal((await readSummary(db, '1M'))?.currencies[0].value, 106);
  await refreshIndices(db, next + 2000, request); assert.equal(calls, 3, 'retry backoff prevents a provider request storm');
});

test('month boundaries and client caches reject corrupt, mismatched or oversized payloads', async t => {
  assert.equal(indexPeriodStart('2026-03-31', '1M'), '2026-02-28');
  assert.equal(indexPeriodStart('2024-02-29', '1Y'), '2023-02-28');
  assert.equal(new Date(nextIndexPublication(Date.parse('2026-11-27T18:00:00Z'))).toISOString(), '2026-11-30T17:15:00.000Z');
  const db = database(t); await writeDataset(db, small);
  const summary = (await readSummary(db, '1M'))!;
  assert.equal(parseIndexSummary({ ...summary, source: 'Unknown' }), null);
  assert.equal(parseIndexSummary(summary, '5Y'), null);
  assert.equal(parseIndexSummary({ ...summary, currencies: [...summary.currencies, ...summary.currencies] }), null);
  const history = (await readHistory(db, '1M', ['GBP']))!;
  assert.equal(parseIndexHistory(history, '1M', ['USD']), null);
  assert.equal(parseIndexHistory({ ...history, series: [{ code: 'GBP', points: [['2026-11-01', 0]] }] }), null);
  assert.equal(parseIndexHistory({ ...history, series: [{ code: 'GBP', points: [['2026-11-30', 1]] }] }), null);
});
