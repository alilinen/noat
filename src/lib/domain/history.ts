import { isAssetCode, isRecord } from './catalog.ts';
import { pegPath, fixedCross, type PegRule } from './pegs.ts';
import { isDate, isQuote, isTimestamp, observationTime, type Quote, type Snapshot } from './rates.ts';

export const historyRanges = ['24H', '7D', '1M', '1Y', '5Y', 'Max'] as const;
export type HistoryRange = typeof historyRanges[number];
export type IntradayRange = '24H' | '48H';
export const bucketMs = 15 * 60_000;
export const bucketAt = (at: number) => Math.floor(at / bucketMs) * bucketMs;
export interface Checkpoint { bucket: number; capturedAt: string; snapshot: Snapshot }
export interface HistoryPoint {
  time: string; value: number | null; capturedAt: string | null;
  baseQuote?: Quote; targetQuote?: Quote; reference?: ReferenceObservation; carried: boolean; sourceKey: string | null;
}
export interface HistorySeries {
  base: string; target: string; range: HistoryRange | IntradayRange; points: HistoryPoint[];
  coverage: { from: string | null; to: string | null; available: number; expected: number };
  change: number | null;
  /** Presentation only: latest rate, not historical observations. Never persisted. */
  latestRateFallback?: boolean;
  // Compact daily observations for exact statistics beneath long-range samples.
  detail?: { sources: string[]; values: [utcDay: number, value: number | null, source: number][] };
}
export interface IntradayBatch { schemaVersion: 1; base: string; range: IntradayRange; generatedAt: string; series: Record<string, HistorySeries> }

function sourceKey(quote: Quote): string {
  return quote.source === 'official-peg' ? `official-peg:${JSON.stringify(quote.peg.rules)}:${quote.peg.anchor}:${quote.peg.market ? sourceKey(quote.peg.market) : 'fixed'}`
    : quote.source === 'identity' ? 'identity' : `${quote.source}:${quote.sourceSymbol}`;
}
function observationKey(quote: Quote): string {
  return quote.source === 'identity' ? sourceKey(quote) : quote.source === 'official-peg' ? `${sourceKey(quote)}:${quote.peg.market ? observationKey(quote.peg.market) : 'fixed'}` : `${sourceKey(quote)}:${observationTime(quote)}`;
}
function timely(quote: Quote, bucket: number): boolean {
  if (quote.source === 'identity') return true;
  if (quote.source === 'official-peg') return !quote.peg.market || timely(quote.peg.market, bucket);
  const age = bucket - Date.parse(observationTime(quote));
  return age >= -bucketMs && age <= (quote.cadence === 'streaming' ? bucketMs : quote.cadence === 'hourly' ? 90 * 60_000 : 3 * 86_400_000);
}

export function buildIntraday(checkpoints: Checkpoint[], base: string, targets: string[], range: IntradayRange, now = Date.now()): IntradayBatch {
  const end = bucketAt(now), start = end - (range === '48H' ? 48 : 24) * 3_600_000;
  const samples = new Map(checkpoints.map(point => [point.bucket, point]));
  const series: Record<string, HistorySeries> = {};
  for (const target of targets) {
    const points: HistoryPoint[] = [];
    let previous = '';
    for (let bucket = start; bucket <= end; bucket += bucketMs) {
      const sample = samples.get(bucket), a = sample?.snapshot.quotes[base], b = sample?.snapshot.quotes[target];
      const value = a && b ? b.usdRate / a.usdRate : null;
      const valid = value !== null && value > 0 && Number.isFinite(value);
      const key = a && b ? `${observationKey(a)}|${observationKey(b)}` : '';
      const carried = !!(valid && (key === previous || !timely(a!, bucket) || !timely(b!, bucket)));
      points.push({ time: new Date(bucket).toISOString(), value: valid ? value : null,
        capturedAt: sample?.capturedAt ?? null, ...(a && b ? { baseQuote: a, targetQuote: b } : {}),
        carried, sourceKey: a && b ? `${sourceKey(a)}|${sourceKey(b)}` : null });
      previous = key;
    }
    const available = points.filter(p => p.value !== null);
    const last = points.at(-1)!;
    const comparison = points.slice(-97);
    const old = comparison[0];
    const comparable = comparison.length === 97 && old.value !== null && last.value !== null
      && comparison.filter(p => p.value !== null).length >= 73
      && comparison.every(p => p.value === null || p.sourceKey === last.sourceKey)
      && [old, last].every(p => p.baseQuote && p.targetQuote && timely(p.baseQuote, Date.parse(p.time)) && timely(p.targetQuote, Date.parse(p.time)))
      && (base === target || observationKey(old.baseQuote!) !== observationKey(last.baseQuote!) || observationKey(old.targetQuote!) !== observationKey(last.targetQuote!)
        || [old.baseQuote, old.targetQuote].every(q => q?.source === 'identity' || q?.source === 'official-peg' && !q.peg.market));
    series[target] = { base, target, range, points, coverage: { from: available[0]?.time ?? null, to: available.at(-1)?.time ?? null, available: available.length, expected: points.length },
      change: comparable ? (last.value! / old.value! - 1) * 100 : null };
  }
  return { schemaVersion: 1, base, range, generatedAt: new Date(now).toISOString(), series };
}

// Split rather than join gaps, source transitions or carried observations into fictitious live movement.
export function historySegments(points: HistoryPoint[], connectObservations = false): HistoryPoint[][] {
  if (connectObservations) {
    const known = points.filter(point => point.value !== null);
    return known.length ? [known] : [];
  }
  const segments: HistoryPoint[][] = [];
  let current: HistoryPoint[] = [];
  for (const point of points) {
    if (point.value === null) { current = []; continue; }
    if (!current.length || point.carried || current.at(-1)!.carried || point.sourceKey !== current.at(-1)!.sourceKey) {
      current = []; segments.push(current);
    }
    current.push(point);
  }
  return segments;
}

export function parseIntraday(input: unknown): IntradayBatch | null {
  if (!isRecord(input) || input.schemaVersion !== 1 || !isAssetCode(input.base) || !['24H','48H'].includes(String(input.range))
    || !isTimestamp(input.generatedAt) || !isRecord(input.series) || Object.keys(input.series).length > 50) return null;
  for (const [target, item] of Object.entries(input.series)) {
    if (!isAssetCode(target) || !isRecord(item) || item.base !== input.base || item.target !== target || item.range !== input.range || !Array.isArray(item.points)
      || item.points.length > 193 || !isRecord(item.coverage) || !(item.change === null || typeof item.change === 'number' && Number.isFinite(item.change))) return null;
    let before = '';
    for (const p of item.points) {
      if (!isRecord(p) || !isTimestamp(p.time) || p.time <= before || !(p.value === null || typeof p.value === 'number' && p.value > 0 && Number.isFinite(p.value))
        || !(p.capturedAt === null || isTimestamp(p.capturedAt)) || typeof p.carried !== 'boolean' || !(p.sourceKey === null || typeof p.sourceKey === 'string')) return null;
      if (p.value !== null) {
        const validLeg = (quote: unknown, code: string) => isQuote(quote, { code, name: code, symbol: code, precision: 2, type: 'fiat', sources: ['identity', 'finnhub', 'oxr', 'frankfurter', 'official-peg'], history: { intraday: true, reference: false } }, p.time as string);
        if (!validLeg(p.baseQuote, input.base as string) || !validLeg(p.targetQuote, target)) return null;
        const a = p.baseQuote as Quote, b = p.targetQuote as Quote;
        for (const quote of [a, b]) if (quote.source === 'official-peg' && quote.peg.market && !validLeg(quote.peg.market, quote.peg.anchor)) return null;
        if (p.value !== b.usdRate / a.usdRate) return null;
      }
      before = p.time;
    }
    const available = item.points.filter(p => p.value !== null);
    if (item.coverage.available !== available.length || item.coverage.expected !== item.points.length
      || item.coverage.from !== (available[0]?.time ?? null) || item.coverage.to !== (available.at(-1)?.time ?? null)) return null;
  }
  return { schemaVersion: 1, base: input.base, range: input.range as IntradayRange, generatedAt: input.generatedAt, series: input.series as Record<string, HistorySeries> };
}

export function intradaySeries(batch: IntradayBatch | null, target: string, range: IntradayRange): HistorySeries | undefined {
  const series = batch?.series[target];
  if (!series || range === '48H') return series;
  const points = series.points.slice(-97), available = points.filter(p => p.value !== null);
  return { ...series, range, points, coverage: { from: available[0]?.time ?? null, to: available.at(-1)?.time ?? null, available: available.length, expected: points.length } };
}

export type ReferenceRange = Exclude<HistoryRange, IntradayRange>;
export interface ReferenceObservation {
  policy: 'frankfurter-blended' | 'frankfurter-usd-cross' | 'official-peg' | 'identity';
  base: string; quote: string; rate: number; observedOn: string;
  pegRules?: PegRule[];
  providers?: { key: string; date: string; rate: number; excluded?: boolean }[];
}
export interface ReferenceHistory {
  schemaVersion: 1; generatedAt: string; series: HistorySeries;
  archive?: { complete: boolean; months: number; expected: number };
  requested: { from: string; to: string; group: 'day' | 'week' | 'month' };
}

export function parseReferenceHistory(input: unknown): ReferenceHistory | null {
  if (!isRecord(input) || input.schemaVersion !== 1 || !isTimestamp(input.generatedAt) || !isRecord(input.series) || !isRecord(input.requested)) return null;
  if (input.archive !== undefined && (!isRecord(input.archive) || typeof input.archive.complete !== 'boolean'
    || !Number.isInteger(input.archive.months) || !Number.isInteger(input.archive.expected)
    || Number(input.archive.months) < 0 || Number(input.archive.expected) < 1 || Number(input.archive.expected) > 1200
    || input.archive.complete !== (Number(input.archive.months) >= Number(input.archive.expected)))) return null;
  const s = input.series, request = input.requested;
  if (!isAssetCode(s.base) || !isAssetCode(s.target) || !['7D','1M','1Y','5Y','Max'].includes(String(s.range))
    || !isDate(request.from) || !isDate(request.to) || request.from > request.to || !['day','week','month'].includes(String(request.group))
    || request.group !== (s.range === 'Max' ? 'month' : s.range === '5Y' ? 'week' : 'day')
    || !Array.isArray(s.points) || s.points.length > 4096 || !isRecord(s.coverage) || s.change !== null) return null;
  let previous = '';
  for (const p of s.points) {
    if (!isRecord(p) || !isTimestamp(p.time) || p.time <= previous || p.time.slice(0,10) < request.from || p.time.slice(0,10) > request.to
      || !(p.capturedAt === null || isTimestamp(p.capturedAt)) || typeof p.carried !== 'boolean' || !(p.sourceKey === null || typeof p.sourceKey === 'string' && p.sourceKey.length <= 2048)) return null;
    if (p.value !== null) {
      if (typeof p.value !== 'number' || !(p.value > 0) || !Number.isFinite(p.value) || !isRecord(p.reference)) return null;
      const r = p.reference, day = p.time.slice(0,10), a = pegPath(s.base, day), b = pegPath(s.target, day);
      if (p.capturedAt === null || p.capturedAt > input.generatedAt || day > input.generatedAt.slice(0,10)
        || JSON.stringify(r.pegRules ?? []) !== JSON.stringify([...a.rules,...b.rules])) return null;
      if (!isDate(r.observedOn) || r.observedOn !== day || r.base !== a.anchor || r.quote !== b.anchor
        || typeof r.rate !== 'number' || !(r.rate > 0) || !Number.isFinite(r.rate)
        || !['frankfurter-blended','frankfurter-usd-cross','official-peg','identity'].includes(String(r.policy))) return null;
      const fixed = fixedCross(s.base, s.target, day);
      if (r.policy === 'official-peg' ? !fixed || r.rate !== 1 || p.value !== fixed.rate
        : r.policy === 'identity' ? s.base !== s.target || p.value !== 1 || r.rate !== 1
        : a.anchor === b.anchor || p.value !== r.rate * Number(b.numerator * a.denominator) / Number(b.denominator * a.numerator)) return null;
      if (r.providers !== undefined && (!Array.isArray(r.providers) || r.providers.length > 128 || !r.providers.every(v => isRecord(v)
        && typeof v.key === 'string' && v.key.length > 0 && v.key.length <= 64 && isDate(v.date) && v.date <= day
        && typeof v.rate === 'number' && v.rate > 0 && Number.isFinite(v.rate) && (v.excluded === undefined || typeof v.excluded === 'boolean')))) return null;
    }
    previous = p.time;
  }
  if (s.detail !== undefined) {
    if (!isRecord(s.detail) || !Array.isArray(s.detail.sources) || s.detail.sources.length > 256
      || !s.detail.sources.every(key => typeof key === 'string' && key.length <= 2048)
      || !Array.isArray(s.detail.values) || s.detail.values.length > 32000) return null;
    let before = -Infinity;
    for (const entry of s.detail.values) {
      if (!Array.isArray(entry) || entry.length !== 3 || !Number.isInteger(entry[0]) || entry[0] <= before
        || entry[0] < Date.parse(request.from) / 86400000 || entry[0] > Date.parse(request.to) / 86400000
        || !(entry[1] === null || typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0)
        || !Number.isInteger(entry[2]) || (entry[1] === null ? entry[2] !== -1 : entry[2] < 0 || entry[2] >= s.detail.sources.length)) return null;
      before = entry[0];
    }
  }
  const available = s.points.filter(p => p.value !== null);
  if (s.coverage.available !== available.length || s.coverage.expected !== s.points.length || s.coverage.from !== (available[0]?.time ?? null)
    || s.coverage.to !== (available.at(-1)?.time ?? null)) return null;
  return input as unknown as ReferenceHistory;
}

export interface PreviewBatch {
  schemaVersion: 1; base: string; range: '7D' | '1M' | '5Y'; generatedAt: string; series: Record<string, ReferenceHistory>;
}
export function parsePreviews(input: unknown): PreviewBatch | null {
  if (!isRecord(input) || input.schemaVersion !== 1 || !isAssetCode(input.base) || !['7D', '1M', '5Y'].includes(String(input.range))
    || !isTimestamp(input.generatedAt) || !isRecord(input.series) || Object.keys(input.series).length > 50) return null;
  for (const [code, item] of Object.entries(input.series)) {
    const history = parseReferenceHistory(item);
    if (!isAssetCode(code) || !history || history.series.base !== input.base || history.series.target !== code
      || history.series.range !== input.range || history.generatedAt !== input.generatedAt) return null;
  }
  return input as unknown as PreviewBatch;
}

/** Add only the newest server-persisted publication to the archived checkpoints.
 * Recomputed from the immutable archive, so client ticks never fabricate history.
 */
export function withLatestIntraday(series: HistorySeries | undefined, snapshot: Snapshot | null, base: string, target: string, now: number): HistorySeries | undefined {
  if (!snapshot || snapshot.dataKind !== 'market' || series?.base !== base || series.target !== target || series.range !== '24H') return series;
  const a = snapshot.quotes[base], b = snapshot.quotes[target], captured = Date.parse(snapshot.generatedAt);
  const end = series.points.at(-1);
  if (!a || !b || !end || !Number.isFinite(captured) || captured > now || captured <= Date.parse(end.time)) return series;
  const previous = series.points.findLast(point => point.value !== null);
  const key = `${observationKey(a)}|${observationKey(b)}`;
  if (previous?.baseQuote && previous.targetQuote && key === `${observationKey(previous.baseQuote)}|${observationKey(previous.targetQuote)}`) return series;
  const value = b.usdRate / a.usdRate;
  if (!Number.isFinite(value) || value <= 0 || !timely(a, captured) || !timely(b, captured)) return series;
  const point: HistoryPoint = { time: snapshot.generatedAt, capturedAt: snapshot.generatedAt, value, baseQuote: a, targetQuote: b,
    carried: false, sourceKey: `${sourceKey(a)}|${sourceKey(b)}` };
  const points = [...series.points.filter(p => Date.parse(p.time) >= captured - 86400000), point];
  const available = points.filter(p => p.value !== null), first = points[0];
  const comparable = series.change !== null && first?.value !== null && first?.value !== undefined && available.every(p => p.sourceKey === point.sourceKey);
  return { ...series, points, change: comparable ? (value / first.value! - 1) * 100 : null,
    coverage: { from: available[0]?.time ?? null, to: point.time, available: available.length, expected: points.length } };
}
