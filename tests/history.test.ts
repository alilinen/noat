import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIntraday, historySegments } from '../src/lib/domain/history.ts';
import { fixtureSnapshot } from './fixtures/pocket.ts';
import type { Snapshot } from '../src/lib/domain/rates.ts';
const end = Date.UTC(2026, 10, 18, 12);
const stamp = (t: number) => new Date(t).toISOString();
const sample = (t: number, rate = 0.8) => ({ bucket: t, capturedAt: stamp(t + 1000), snapshot: { ...fixtureSnapshot, dataKind: 'market', generatedAt: stamp(t), quotes: { USD: fixtureSnapshot.quotes.USD, GBP: { ...fixtureSnapshot.quotes.GBP, usdRate: rate, observedAt: stamp(t), receivedAt: stamp(t) } } } as Snapshot });
test('aligned boundaries distinguish real zero from missing and source-incompatible change', () => {
  const samples = Array.from({ length: 97 }, (_, i) => sample(end - (96 - i) * 900000));
  const series = buildIntraday(samples, 'GBP', ['USD'], '24H', end).series.USD;
  assert.equal(series.points.length, 97);
  assert.equal(series.change, 0);
  assert.equal(buildIntraday([samples[0], samples.at(-1)!], 'GBP', ['USD'], '24H', end).series.USD.change, null);
  const changed = [...samples.slice(0, -1), sample(end, 1)];
  assert.equal(buildIntraday(changed, 'USD', ['GBP'], '24H', end).series.GBP.change, 25);
  assert.deepEqual(series.coverage, { from: stamp(end - 86400000), to: stamp(end), available: 97, expected: 97 });
  assert.equal(buildIntraday(samples.slice(1), 'GBP', ['USD'], '24H', end).series.USD.change, null);
  samples[45].snapshot.quotes.GBP = { ...samples[45].snapshot.quotes.GBP, source: 'finnhub', cadence: 'streaming' } as never;
  assert.equal(buildIntraday(samples, 'GBP', ['USD'], '24H', end).series.USD.change, null);
});

test('missed buckets, carried stale quotes and source transitions are separate chart segments', () => {
  const first = sample(end - 3 * 900000), carried = sample(end - 2 * 900000);
  carried.snapshot.quotes = first.snapshot.quotes;
  const batch = buildIntraday([first, carried, sample(end)], 'GBP', ['USD'], '24H', end);
  const points = batch.series.USD.points.slice(-4);
  const connected = historySegments(points, true);
  assert.equal(connected.length, 1);
  assert.deepEqual(connected[0], points.filter(point => point.value !== null));
  assert.equal(points[1].carried, true);
  assert.equal(points[2].value, null);
  assert.deepEqual(historySegments(points).map(s => s.length), [1, 1, 1]);
  assert.equal(points[0].baseQuote?.source, 'oxr');
  assert.equal(points[0].capturedAt, stamp(end - 3 * 900000 + 1000));
});

test('cache parsing rejects malformed legs and fabricated cross values', async () => {
  const { parseIntraday } = await import('../src/lib/domain/history.ts');
  const batch = buildIntraday([sample(end)], 'GBP', ['USD'], '24H', end);
  assert.ok(parseIntraday(batch));
  batch.series.USD.points.at(-1)!.value = 1234;
  assert.equal(parseIntraday(batch), null);
});

test('official peg history retains anchor market age and detects anchor source transitions', async () => {
  const { applyPegQuotes } = await import('../src/lib/domain/pegs.ts');
  const { pocketAssets } = await import('../src/lib/domain/catalog.ts');
  const assets = [...pocketAssets, { ...pocketAssets[0], code: 'GIP', sources: ['official-peg' as const] }];
  const samples = Array.from({ length: 97 }, (_, i) => {
    const item = sample(end - (96 - i) * 900000);
    if (i >= 50) item.snapshot.quotes.GBP = { ...item.snapshot.quotes.GBP, source: 'finnhub', cadence: 'streaming' } as never;
    item.snapshot.quotes = applyPegQuotes(item.snapshot.quotes, assets, item.snapshot.generatedAt);
    return item;
  });
  const { parseIntraday } = await import('../src/lib/domain/history.ts');
  const batch = buildIntraday(samples, 'USD', ['GIP'], '24H', end);
  assert.ok(parseIntraday(batch));
  assert.equal(batch.series.GIP.change, null);
  assert.notEqual(batch.series.GIP.points[0].sourceKey, batch.series.GIP.points.at(-1)!.sourceKey);
  const quote = batch.series.GIP.points[0].targetQuote;
  assert.equal(quote?.source, 'official-peg');
  if (quote?.source === 'official-peg') assert.equal(quote.peg.market?.assetCode, 'GBP');
});

test('live chart tails use a server publication, retain stored provenance and never mutate the archive', async () => {
  const { withLatestIntraday } = await import('../src/lib/domain/history.ts');
  const { intradayDisplay } = await import('../src/lib/domain/history-view.ts');
  const stored = buildIntraday([sample(end - 900000), sample(end)], 'GBP', ['USD'], '24H', end).series.USD;
  const before = JSON.stringify(stored);
  const tick = sample(end + 10000, 0.81).snapshot;
  const updated = withLatestIntraday(stored, tick, 'GBP', 'USD', end + 11000)!;
  assert.equal(updated.points.at(-1)!.time, tick.generatedAt);
  assert.equal(updated.points.at(-1)!.baseQuote!.source, 'oxr');
  assert.equal(updated.points.at(-1)!.value, 1 / 0.81);
  assert.equal(intradayDisplay(updated, 'GBP', 'USD', 1 / 0.81, end + 11000).latestRateFallback, undefined);
  assert.equal(JSON.stringify(stored), before);
  assert.equal(withLatestIntraday(stored, { ...tick, dataKind: 'fixture' }, 'GBP', 'USD', end + 11000), stored);
  assert.equal(withLatestIntraday(stored, tick, 'GBP', 'USD', end + 9000), stored);
  const unchanged = { ...tick, quotes: stored.points.at(-1)!.baseQuote ? sample(end).snapshot.quotes : {} };
  assert.equal(withLatestIntraday(stored, unchanged, 'GBP', 'USD', end + 11000), stored);
  // Historical daily points become gaps once real intraday observations exist.
  const mixed = { ...updated, points: updated.points.map((point, i) => i === 95 ? { ...point, baseQuote: { ...point.baseQuote, cadence: 'daily' } as never } : point) };
  const visible = intradayDisplay(mixed, 'GBP', 'USD', 1 / .81, end + 11000);
  assert.equal(visible.latestRateFallback, undefined);
  assert.equal(visible.points[95].value, null);
});
