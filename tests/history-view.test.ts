import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactTime, historySummary, invertHistory, scaleHistory } from '../src/lib/domain/history-view.ts';
import type { HistorySeries } from '../src/lib/domain/history.ts';
const series: HistorySeries = { base: 'GBP', target: 'EUR', range: '1M', change: null, coverage: { from: null, to: null, available: 4, expected: 4 },
  points: [2, 4, 1, 3].map((value, i) => ({ time: `2026-11-${20 + i}T00:00:00.000Z`, value, carried: false, sourceKey: 'reference', capturedAt: null })) };
test('timeframe and either drag direction calculate chronological change and extremes', () => {
  const all = historySummary(series); assert.equal(all.delta, 1); assert.equal(all.percent, 50); assert.equal(all.low, 1); assert.equal(all.high, 4);
  const bounds: [number, number] = [Date.parse(series.points[1].time), Date.parse(series.points[2].time)];
  const selected = historySummary(series, bounds); assert.equal(selected.delta, -3); assert.equal(selected.percent, -75);
  assert.deepEqual(historySummary(series, [bounds[1], bounds[0]]), selected);
});
test('inversion recalculates values, percent and extremes without changing source data', () => {
  const inverse = invertHistory(series)!; assert.equal(inverse.base, 'EUR'); assert.equal(inverse.target, 'GBP');
  assert.equal(series.points[0].value, 2);
  const summary = historySummary(inverse); assert.equal(summary.low, .25); assert.equal(summary.high, 1);
  assert.ok(Math.abs(summary.percent! + 33.3333333333) < .00001);
});
test('no fabricated changes for a single observation, carried endpoints or source changes', () => {
  assert.equal(historySummary(undefined).delta, null);
  assert.equal(historySummary({ ...series, points: series.points.slice(0, 1) }).delta, null);
  assert.equal(historySummary({ ...series, points: series.points.map((p, i) => ({ ...p, carried: i === 0 })) }).delta, null);
  assert.equal(historySummary({ ...series, points: series.points.map((p, i) => ({ ...p, sourceKey: i ? 'new' : 'old' })) }).delta, null);
  const gap = { ...series, points: series.points.map((p, i) => ({ ...p, value: i === 1 ? null : p.value })) };
  assert.equal(historySummary(gap).gaps, true); assert.equal(historySummary(gap).percent, 50);
});
test('timestamps are compact, UTC and preserve older years and daily precision', () => {
  const now = Date.parse('2026-11-24T12:00:00Z');
  assert.equal(compactTime('2026-11-24T09:04:23Z', now), '24 Nov 09:04');
  assert.equal(compactTime('2025-11-24', now), '24 Nov 25');
  assert.equal(compactTime(null, now), '—');
});

test('base amounts scale values and changes, preserving rates, gaps and sensible zero totals', () => {
  const scaled = historySummary(scaleHistory(series, 100));
  assert.equal(scaled.low, 100); assert.equal(scaled.high, 400);
  assert.equal(scaled.delta, 100); assert.equal(scaled.percent, 50);
  assert.equal(series.points[0].value, 2);
  const zero = historySummary(scaleHistory(series, 0));
  assert.equal(zero.delta, 0); assert.equal(zero.percent, null); assert.equal(zero.high, 0);
  assert.equal(historySummary(scaleHistory(series, -10)).low, -40);
  assert.equal(historySummary(scaleHistory(series, null)).count, 0);
  assert.equal(historySummary(scaleHistory(series, Number.MAX_VALUE)).count, 1);
  assert.equal(historySummary(scaleHistory(invertHistory(series), 100)).low, 25);
});

test('daily and missing intraday data display only the latest rate, without invented statistics', async () => {
  const { intradayDisplay } = await import('../src/lib/domain/history-view.ts');
  const { populatedHistory } = await import('./fixtures/history.ts');
  const end = Date.now();
  const hourly: HistorySeries = { ...populatedHistory(['EUR'], 'GBP', end).series.EUR, range: '24H' };
  assert.equal(intradayDisplay(hourly, 'GBP', 'EUR', 2, end), hourly);
  const daily = { ...hourly, points: hourly.points.map(point => ({ ...point,
    baseQuote: point.baseQuote && point.baseQuote.source === 'oxr' ? { ...point.baseQuote, cadence: 'daily' as const } : point.baseQuote })) };
  for (const input of [daily, undefined, { ...hourly, points: hourly.points.slice(0, 1) }]) {
    const flat = intradayDisplay(input, 'GBP', 'EUR', 1.25, end);
    assert.equal(flat.latestRateFallback, true);
    assert.deepEqual(flat.points.map(p => p.value), [1.25, 1.25]);
    assert.equal(Date.parse(flat.points[1].time) - Date.parse(flat.points[0].time), 86400000);
    assert.equal(flat.coverage.available, 0);
    assert.equal(historySummary(flat).percent, null);
    assert.equal(historySummary(scaleHistory(invertHistory(flat), 100)).low, null);
  }
  assert.deepEqual(intradayDisplay(undefined, 'GBP', 'EUR', null, end).points.map(p => p.value), [null, null]);
});
