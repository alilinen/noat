import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMarketCache, historyCacheKey, selectSnapshot } from '../src/lib/storage/public-cache.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from './fixtures/pocket.ts';

const snapshot = { ...fixtureSnapshot, dataKind: 'market' as const, revision: 10 };
test('public cache validates the complete catalog and market snapshot without accepting development data in production', () => {
  const record = { schemaVersion: 1, catalog: pocketAssets, snapshot };
  assert.deepEqual(parseMarketCache(record), record);
  for (const bad of [{ ...record, schemaVersion: 9 }, { ...record, catalog: [{}] },
    { ...record, snapshot: fixtureSnapshot }, { ...record, snapshot: { ...snapshot, quotes: {} } }]) {
    assert.equal(parseMarketCache(bad), null);
  }
  assert.ok(parseMarketCache({ ...record, snapshot: fixtureSnapshot }, true));
});
test('late HTTP and cached snapshots cannot replace a newer stream revision', () => {
  assert.equal(selectSnapshot(snapshot, { ...snapshot, revision: 9 }), snapshot);
  assert.equal(selectSnapshot(snapshot, { ...snapshot, revision: 10 }), snapshot);
  assert.equal(selectSnapshot(snapshot, fixtureSnapshot), snapshot);
  assert.equal(selectSnapshot(fixtureSnapshot, snapshot), snapshot);
});
test('history keys preserve query meaning, normalize parameter order and refuse private routes', () => {
  assert.equal(historyCacheKey('/api/rates/intraday?target=EUR&base=GBP&range=48H'),
    historyCacheKey('/api/rates/intraday?range=48H&base=GBP&target=EUR'));
  assert.notEqual(historyCacheKey('/api/rates/intraday?base=GBP'), historyCacheKey('/api/rates/intraday?base=EUR'));
  assert.equal(historyCacheKey('/api/rates/previews?symbols=EUR&base=GBP'), '/api/rates/previews?base=GBP&symbols=EUR');
  assert.throws(() => historyCacheKey('/api/account/preferences'));
});
