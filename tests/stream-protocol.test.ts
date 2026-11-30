import test from 'node:test';
import assert from 'node:assert/strict';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { applyStreamFrame, streamSession } from '../src/lib/domain/stream.ts';
import { fixtureSnapshot } from './fixtures/pocket.ts';

test('the browser applies a whole linked delta, ignores older snapshots and requests a fresh snapshot after a gap', () => {
  const first = { ...fixtureSnapshot, dataKind: 'market' as const, revision: 10 };
  const snapshot = JSON.stringify({ type: 'snapshot', snapshot: first });
  const delta = { type: 'delta', schemaVersion: 1, previousRevision: 10, revision: 14,
    generatedAt: '2026-11-18T12:00:00.000Z', quotes: { GBP: { ...first.quotes.GBP, usdRate: 0.81 } } };
  const next = applyStreamFrame(JSON.stringify(delta), first, pocketAssets, false);
  assert.deepEqual(next, { ...first, revision: 14, generatedAt: delta.generatedAt, quotes: { ...first.quotes, ...delta.quotes } });
  assert.equal(applyStreamFrame(snapshot, next, pocketAssets, true), next);
  assert.deepEqual(applyStreamFrame(snapshot, null, pocketAssets, true), first);
  for (const bad of [{ ...delta, previousRevision: 9 }, { ...delta, revision: 10 }, { ...delta, schemaVersion: 8 },
    { ...delta, quotes: { ...delta.quotes, EUR: { ...first.quotes.EUR, usdRate: -1 } } }, { ...delta, quotes: {} }]) {
    assert.equal(applyStreamFrame(JSON.stringify(bad), first, pocketAssets, false), null);
  }
  assert.equal(applyStreamFrame(JSON.stringify(delta), first, pocketAssets, true), null);
  assert.equal(first.quotes.GBP.usdRate, 0.8);
});

test('stale streaming observations distinguish OANDA regular FX hours across DST and all-hours crypto', () => {
  const fx = { ...fixtureSnapshot.quotes.GBP, assetCode: 'GBP', source: 'finnhub', cadence: 'streaming',
    sourceSymbol: 'OANDA:GBP_USD', timePrecision: 'timestamp', observedAt: '2026-01-01T12:00:00.000Z' } as const;
  const weekday = Date.parse('2026-12-25T12:00:00Z');
  assert.equal(streamSession(fx, 'fiat', Date.parse('2026-07-05T21:04:00Z')), 'Outside regular FX hours');
  assert.equal(streamSession(fx, 'fiat', Date.parse('2026-07-05T21:06:00Z')), 'No recent trade');
  assert.equal(streamSession(fx, 'fiat', Date.parse('2026-12-06T21:06:00Z')), 'Outside regular FX hours');
  assert.equal(streamSession(fx, 'fiat', weekday), 'No recent trade');
  assert.equal(streamSession({ ...fx, sourceSymbol: 'COINBASE:BTC-USD' }, 'crypto',
    Date.parse('2026-12-05T12:00:00Z')), 'No recent trade');
  assert.equal(streamSession({ ...fx, observedAt: new Date(weekday).toISOString() }, 'fiat', weekday), 'Recent trade');
});
