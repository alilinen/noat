import assert from 'node:assert/strict';
import { test } from 'node:test';
import { commonIndexLines, pointTime, selectedIndexStats, snapIndexSelection, pulseData } from '../src/lib/domain/index-charts.ts';
import type { IndexHistory } from '../src/lib/domain/indices.ts';
const history: IndexHistory = {
  schemaVersion: 1, source: 'ECB', base: '1999 Q1 = 100', latestDate: '2026-11-26', fetchedAt: '2026-11-27T12:00:00Z', period: '1M',
  series: [
    { code: 'GBP', points: [['2026-11-23', 90], ['2026-11-24', 99], ['2026-11-25', 108], ['2026-11-26', 118.8]] },
    { code: 'USD', points: [['2026-11-24', 200], ['2026-11-25', 220], ['2026-11-26', 242]] }
  ]
};
test('comparison rebases on shared real observations, not individual first dates', () => {
  const lines = commonIndexLines(history, ['GBP', 'USD']);
  assert.equal(lines[0].points[0][0], '2026-11-24');
  assert.deepEqual(lines.map(line => line.points[0][1]), [100, 100]);
  assert.equal(lines[0].points.at(-1)![1], 120);
  assert.equal(lines[1].points.at(-1)![1], 121);
  assert.deepEqual(commonIndexLines(history, ['GBP', 'EUR']), []);
});
test('selected percentage uses interval endpoints while low/high stay in the plotted index', () => {
  const lines = commonIndexLines(history, ['GBP', 'USD']);
  const [gbp, usd] = selectedIndexStats(lines, [pointTime('2026-11-25'), pointTime('2026-11-26')]);
  assert(Math.abs(gbp.change - 10) < 1e-10);
  assert(Math.abs(usd.change - 10) < 1e-10);
  assert(Math.abs(gbp.low - 108 / 99 * 100) < 1e-10);
  assert.equal(gbp.high, 120);
  assert.equal(usd.high, 121);
});
test('range selection snaps either direction to two distinct available dates, including edges', () => {
  const times = history.series[1].points.map(([date]) => pointTime(date));
  assert.deepEqual(snapIndexSelection([times[2], times[0]], times), [times[0], times[2]]);
  assert.deepEqual(snapIndexSelection([times[2], times[2]], times), [times[1], times[2]]);
  assert.deepEqual(snapIndexSelection([times[0], times[0]], times), [times[0], times[1]]);
  assert.equal(snapIndexSelection([NaN, times[0]], times), null);
  assert.equal(snapIndexSelection([times[0], times[0]], [times[0]]), null);
});
test('Pulse interval returns compound to the complete period change', () => {
  const lines = commonIndexLines(history, ['GBP', 'USD']);
  for (const period of ['1M', '3M', '6M', '1Y', '5Y'] as const) {
    const pulse = pulseData(lines, period);
    for (const row of pulse.rows) {
      const line = lines.find(line => line.code === row.code)!;
      const compounded = row.cells.reduce((value, cell) => value * (1 + cell.value / 100), 1);
      assert(Math.abs(compounded - line.points.at(-1)![1] / 100) < 1e-10);
      for (let i = 1; i < row.cells.length; i++) assert.equal(row.cells[i].from, row.cells[i - 1].to);
    }
  }
});
