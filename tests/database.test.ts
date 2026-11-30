import type { RateDatabase } from '../src/lib/server/database.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase } from './helpers/database.ts';
import { readCatalog, readPublishedRates, readSnapshot, writeCatalog, writeMarketSnapshot, writeSnapshot } from '../src/lib/server/rates.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { publicRatesResponse } from '../src/lib/server/public-rates.ts';
import { fixtureSnapshot } from './fixtures/pocket.ts';

test('a cached bootstrap permits delivery headers without mutating the cached response', async () => {
  const body = { schemaVersion: 1, catalog: pocketAssets, snapshot: fixtureSnapshot };
  // Fetch-created responses have the same immutable header guard as an HTTP cache hit.
  const cached = await fetch('data:application/json,' + encodeURIComponent(JSON.stringify(body)));
  assert.throws(() => cached.headers.set('X-Test', 'immutable'), TypeError);
  const cache = { match: async () => cached } as unknown as Cache;
  const response = await publicRatesResponse(new URL('https://noat.example/api/rates/bootstrap'), undefined, 'bootstrap', true, cache);
  response.headers.set('X-Noat-Transport', 'poll');
  assert.equal(response.headers.get('X-Noat-Transport'), 'poll');
  assert.equal(cached.headers.get('X-Noat-Transport'), null);
  assert.deepEqual(await response.json(), body);
});

test('Database returns the last valid revision, isolates fixtures, and does not overwrite newer data on retry', async (t) => {
  const proxy = testDatabase();
  t.after(() => proxy.dispose());
  const db = proxy.env.DB;
  const migration = await readFile(new URL('../migrations/sqlite/0001_rates.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  const assets = pocketAssets;
  assert.equal(await readSnapshot(db, assets), null);
  await writeCatalog(db, assets);
  assert.deepEqual((await readCatalog(db)).map(a => a.code), ['AUD','CAD','EUR','GBP','JPY','USD']);
  await assert.rejects(writeSnapshot(db, fixtureSnapshot, assets));
  assert.equal(await writeSnapshot(db, fixtureSnapshot, assets, true), true);
  assert.equal(await readSnapshot(db, assets), null);
  assert.deepEqual(await readSnapshot(db, assets, true), fixtureSnapshot);
  const newer = { ...fixtureSnapshot, revision: 2 };
  assert.equal(await writeSnapshot(db, newer, assets, true), true);
  assert.equal(await writeSnapshot(db, fixtureSnapshot, assets, true), false);
  assert.equal((await readSnapshot(db, assets, true))?.revision, 2);
});

test('the public reader sees one market revision and its exact catalog even across failed or stale writes', async t => {
  const proxy = testDatabase();
  t.after(() => proxy.dispose());
  const db = proxy.env.DB;
  const migration = await readFile(new URL('../migrations/sqlite/0001_rates.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  await writeCatalog(db, pocketAssets);
  await writeSnapshot(db, { ...fixtureSnapshot, revision: 10 }, pocketAssets, true);
  assert.equal(await readPublishedRates(db), null);
  const catalogEndpoint = new URL('https://noat.example/api/catalog');
  const latestEndpoint = new URL('https://noat.example/api/rates/latest');
  assert.equal((await publicRatesResponse(catalogEndpoint, db, 'catalog')).status, 503);
  assert.equal((await publicRatesResponse(catalogEndpoint, db, 'catalog', true)).headers.get('Cache-Control'), 'no-store');
  for (const url of [new URL('?base=USD', latestEndpoint), new URL('?' + 'x'.repeat(2100), catalogEndpoint)]) {
    const response = await publicRatesResponse(url, undefined, 'catalog');
    assert.equal(response.status, 400);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
  const catalog = pocketAssets.filter(a => ['GBP', 'USD'].includes(a.code));
  const market = { ...fixtureSnapshot, dataKind: 'market', quotes: { USD: fixtureSnapshot.quotes.USD, GBP: fixtureSnapshot.quotes.GBP } };
  assert.equal(await writeMarketSnapshot(db, market, catalog), true);
  assert.deepEqual(await readPublishedRates(db), { catalog, snapshot: market });
  const publicCatalog = await publicRatesResponse(catalogEndpoint, db, 'catalog');
  assert.equal(publicCatalog.headers.get('Cache-Control'), 'public, max-age=15');
  assert.deepEqual(await publicCatalog.json(), { schemaVersion: 1, assets: catalog });
  assert.deepEqual(await (await publicRatesResponse(latestEndpoint, db, 'latest')).json(), market);
  const entries = new Map<string, Response>();
  const cache = { match: async (key: string) => entries.get(key)?.clone(), put: async (key: string, value: Response) => { entries.set(key, value); } } as Cache;
  const at = Date.now(), bootstrapEndpoint = new URL('/api/rates/bootstrap', latestEndpoint);
  const bootstrap = await publicRatesResponse(bootstrapEndpoint, db, 'bootstrap', false, cache, at);
  assert.deepEqual(await bootstrap.json(), { schemaVersion: 1, catalog, snapshot: market });
  assert.equal((await publicRatesResponse(bootstrapEndpoint, undefined, 'bootstrap', false, cache, at)).status, 200);
  const delayed = await publicRatesResponse(bootstrapEndpoint, undefined, 'bootstrap', false, cache, at + 60000);
  assert.equal(delayed.status, 200);
  assert.equal(delayed.headers.get('X-Noat-Stale'), 'true');
  assert.deepEqual(await delayed.json(), { schemaVersion: 1, catalog, snapshot: market });
  await db.exec("CREATE TRIGGER reject_write BEFORE UPDATE ON latest_snapshot BEGIN SELECT RAISE(ABORT, 'simulated interruption'); END;");
  await assert.rejects(writeMarketSnapshot(db, { ...market, revision: 2 }, pocketAssets));
  assert.deepEqual(await readPublishedRates(db), { catalog, snapshot: market });
  await db.exec('DROP TRIGGER reject_write');
  assert.equal(await writeMarketSnapshot(db, { ...market, revision: 3 }, catalog, false), true);
  assert.equal(await writeMarketSnapshot(db, { ...market, revision: 2 }, pocketAssets), false);
  assert.deepEqual((await readPublishedRates(db))?.catalog, catalog);
  assert.deepEqual(await readCatalog(db), catalog);
});
