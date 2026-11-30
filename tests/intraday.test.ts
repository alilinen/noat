import type { RateDatabase } from '../src/lib/server/database.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase } from './helpers/database.ts';
import { checkpointHistory, intradayResponse } from '../src/lib/server/intraday.ts';
import { writeCatalog } from '../src/lib/server/rates.ts';
import { fixtureSnapshot } from './fixtures/pocket.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';

test('checkpoint retries preserve actual capture, retain exactly 193 boundaries and leave missed periods empty', async t => {
  const proxy = testDatabase();
  t.after(() => proxy.dispose());
  const db = proxy.env.DB;
  for (const file of ['0001_rates.sql', '0002_intraday.sql']) {
    await db.exec(await readFile(new URL('../migrations/sqlite/' + file, import.meta.url), 'utf8'));
  }
  await writeCatalog(db, pocketAssets);
  const end = Date.UTC(2026, 10, 18, 12), snapshot = { ...fixtureSnapshot, dataKind: 'market' as const };
  for (let i = 194; i >= 0; i--) await checkpointHistory(db, snapshot, pocketAssets, end - i * 900000 + 1234);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM intraday_history').first<{ n: number }>())?.n, 193);
  await checkpointHistory(db, snapshot, pocketAssets, end + 5000);
  assert.equal((await db.prepare('SELECT captured_at AS at FROM intraday_history WHERE bucket = ?').bind(end).first<{ at: string }>())?.at, new Date(end + 1234).toISOString());
  await assert.rejects(checkpointHistory(db, fixtureSnapshot, pocketAssets, end));
  await checkpointHistory(db, snapshot, pocketAssets, end + 2 * 900000 + 1000);
  assert.equal(await db.prepare('SELECT bucket FROM intraday_history WHERE bucket = ?').bind(end + 900000).first(), null);
  const url = new URL('https://noat.test/api/rates/intraday?base=GBP&symbols=EUR,USD&range=48H');
  const entries = new Map<string, Response>();
  const cache = { match: async (key: string) => entries.get(key)?.clone(), put: async (key: string, value: Response) => { entries.set(key, value); } } as Cache;
  const response = await intradayResponse(url, db, cache, end + 1800000);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=300');
  const body = await response.json() as any;
  const canonical = new URL('https://noat.test/api/rates/intraday?range=48H&symbols=USD,EUR&base=GBP');
  assert.deepEqual(await (await intradayResponse(canonical, undefined, cache)).json(), body);
  assert.equal(entries.size, 2);
  const unavailableDb = { prepare: () => { throw new Error('No database reads allowed on a shared capture hit'); } } as unknown as RateDatabase;
  const reused = await intradayResponse(new URL('https://noat.test/api/rates/intraday?base=USD&symbols=GBP&range=48H'), unavailableDb, cache, end + 1800000);
  assert.equal(reused.status, 200);
  assert.equal((await reused.json() as any).series.GBP.points.length, 193);
  assert.equal((await intradayResponse(new URL('?base=GBP&symbols=USD&range=24H', url), db, cache, end, async () => false)).status, 429);
  assert.equal(body.series.USD.points.length, 193);
  assert.equal(body.series.EUR.coverage.available, 192);
  assert.equal(body.series.USD.points.at(-2).value, null);
  for (const query of ['base=BAD&symbols=USD&range=24H','base=GBP&symbols=USD&range=Max','base=GBP&base=USD&symbols=EUR&range=24H','base=GBP&symbols=USD&range=24H&extra=1']) {
    assert.equal((await intradayResponse(new URL('?' + query, url), db)).status, 400);
  }
});
