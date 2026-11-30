import seed from '../../src/lib/server/indices/seed.json' with { type: 'json' };
import { summarize, type IndexDataset } from '../../src/lib/server/indices/store.ts';
import { indexPeriodStart, type IndexHistory, type IndexPeriod, type IndexPoint } from '../../src/lib/domain/indices.ts';

// UI tests use the bundled dataset without consuming the shared HTTP limiter.
// Storage/query behavior and admission are tested separately at their boundary.
export function indexFixture(period: IndexPeriod = '1M') {
  const dataset: IndexDataset = { fetchedAt: seed.fetchedAt, series: seed.series.map(series => ({
    ...series, points: series.values.map((value, i): IndexPoint => [seed.dates[i], value])
  })) };
  const summary = summarize(dataset, period);
  const start = indexPeriodStart(summary.latestDate, period);
  const history: IndexHistory = { schemaVersion: 1, source: 'ECB', base: '1999 Q1 = 100', fetchedAt: summary.fetchedAt,
    latestDate: summary.latestDate, period, series: dataset.series.filter(s => ['GBP','EUR','USD'].includes(s.code))
      .map(s => ({ code: s.code, points: s.points.filter(p => p[0] >= start && p[0] <= summary.latestDate) })) };
  return { summary, history };
}
