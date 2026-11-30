import type { Quote } from './rates.ts';
import type { HistorySeries } from './history.ts';

export function compactTime(at: string | number | null | undefined, now = Date.now()): string {
  if (at == null) return '—';
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return '—';
  const dateOnly = typeof at === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(at);
  return date.toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short',
    ...(date.getUTCFullYear() !== new Date(now).getUTCFullYear() ? { year: '2-digit' } : {}),
    ...(!dateOnly ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}) }).replace(',', '');
}

// Reverse the displayed pair using the same observations, without fetching or altering the converter.
export function invertHistory(series: HistorySeries | undefined): HistorySeries | undefined {
  if (!series) return undefined;
  return { ...series, base: series.target, target: series.base, change: series.change === null ? null : (1 / (1 + series.change / 100) - 1) * 100,
    ...(series.detail ? { detail: { ...series.detail, values: series.detail.values.map(([day, value, source]) => [day, value === null ? null : 1 / value, source] as [number, number | null, number]) } } : {}),
    points: series.points.map(point => ({ ...point, value: point.value === null ? null : 1 / point.value,
      baseQuote: point.targetQuote, targetQuote: point.baseQuote,
      reference: point.reference ? { ...point.reference, base: point.reference.quote, quote: point.reference.base, rate: 1 / point.reference.rate,
        providers: point.reference.providers?.map(provider => ({ ...provider, rate: 1 / provider.rate })) } : undefined })) };
}

// Scale only display values; cached rates and their provenance remain unit observations.
export function scaleHistory(series: HistorySeries | undefined, amount: number | null): HistorySeries | undefined {
  if (!series || amount === 1) return series;
  const scale = (value: number | null) => value === null || amount === null || !Number.isFinite(value * amount) ? null : value * amount;
  return { ...series, points: series.points.map(point => ({ ...point, value: scale(point.value) })),
    ...(series.detail ? { detail: { ...series.detail, values: series.detail.values.map(([day, value, source]) => [day, scale(value), source] as [number, number | null, number]) } } : {}) };
}

export function historySummary(series: HistorySeries | undefined, selection: [number, number] | null = null) {
  const bounds = selection ? [...selection].sort((a, b) => a - b) : null;
  const daily = series?.detail?.values.map(([day, value, source]) => ({ time: new Date(day * 86400000).toISOString(), value, sourceKey: series.detail!.sources[source] ?? null, carried: false }));
  const points = (series?.latestRateFallback ? [] : daily ?? series?.points ?? []).filter(p => !bounds || Date.parse(p.time) >= bounds[0] && Date.parse(p.time) <= bounds[1]);
  const known = points.filter(p => p.value !== null), first = known[0], last = known.at(-1);
  const comparable = known.length >= 2 && !first.carried && !last!.carried && known.every(p => p.sourceKey === first.sourceKey);
  const delta = comparable ? last!.value! - first.value! : null;
  return { from: first?.time, to: last?.time, count: known.length, gaps: known.length < points.length,
    low: known.length ? Math.min(...known.map(p => p.value!)) : null, high: known.length ? Math.max(...known.map(p => p.value!)) : null,
    delta, percent: delta === null || first.value === 0 ? null : delta / first.value! * 100 };
}

// A daily leg cannot supply intraday history, even when its publication date changes.
function intradayLeg(quote: Quote | undefined): boolean {
  if (!quote) return false;
  if (quote.source === 'identity') return true;
  if (quote.source === 'official-peg') return !quote.peg.market || intradayLeg(quote.peg.market);
  return quote.cadence !== 'daily' && quote.timePrecision === 'timestamp';
}
export function intradayDisplay(series: HistorySeries | undefined, base: string, target: string, latest: number | null, now: number): HistorySeries {
  const valid = series?.points.map(point => point.value !== null && (!intradayLeg(point.baseQuote) || !intradayLeg(point.targetQuote))
    ? { ...point, value: null } : point) ?? [];
  const genuine = valid.filter(point => point.value !== null && !point.carried);
  if (series?.range === '24H' && genuine.length >= 2) {
    if (valid.every((point, i) => point === series.points[i])) return series;
    const available = valid.filter(point => point.value !== null);
    return { ...series, points: valid, change: null, coverage: { ...series.coverage,
      from: available[0]?.time ?? null, to: available.at(-1)?.time ?? null, available: available.length } };
  }
  const end = Math.floor(now / 900000) * 900000;
  const value = latest !== null && Number.isFinite(latest) && latest > 0 ? latest : null;
  return { base, target, range: '24H', latestRateFallback: true, change: null,
    coverage: { from: null, to: null, available: 0, expected: 97 },
    points: [end - 86400000, end].map(at => ({ time: new Date(at).toISOString(), value, capturedAt: null, carried: false, sourceKey: 'latest-rate-display' })) };
}
