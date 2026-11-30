import { fixedCross, pegPath } from './pegs.ts';
import { parseReferenceHistory, type HistoryPoint, type HistorySeries, type ReferenceHistory, type ReferenceRange } from './history.ts';

const archiveStart = '1948-06';
export const referenceTtl = 3600;
export interface ArchiveData { rates: Map<string, Map<string, number>>; archivedAt: Map<string, string>; rowsRead: number }
const dayMs = 86400000;
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
export function referenceSpan(range: ReferenceRange, now: number) {
  const to = date(now), start = new Date(to + 'T00:00:00Z');
  if (range === '7D') start.setUTCDate(start.getUTCDate() - 7);
  else if (range !== 'Max') {
    const day = start.getUTCDate(); start.setUTCDate(1);
    if (range === '1M') start.setUTCMonth(start.getUTCMonth() - 1);
    else start.setUTCFullYear(start.getUTCFullYear() - (range === '5Y' ? 5 : 1));
    start.setUTCDate(Math.min(day, new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return { from: range === 'Max' ? archiveStart + '-01' : date(start.getTime()), to,
    group: range === 'Max' ? 'month' as const : range === '5Y' ? 'week' as const : 'day' as const };
}

// Keep endpoints and every gap/source boundary. Other long-range samples use the
// last observed daily value of a week/month, never a fictitious provider average.
export function sampleHistory(points: HistoryPoint[], group: 'day' | 'week' | 'month') {
  if (group === 'day') return points;
  const bucket = (time: string) => group === 'month' ? time.slice(0, 7) : Math.floor((Date.parse(time) / dayMs + 3) / 7);
  const chosen = new Set<number>();
  const buckets = new Map<string | number, number[]>();
  for (let i = 0; i < points.length; i++) {
    const key = bucket(points[i].time), group = buckets.get(key) ?? [];
    group.push(i); buckets.set(key, group);
    if (i && points[i].sourceKey !== points[i-1].sourceKey && points[i].value !== null && points[i-1].value !== null) { chosen.add(i-1); chosen.add(i); }
  }
  for (const indices of buckets.values()) {
    const last = indices.findLast(i => points[i].value !== null);
    if (last !== undefined) chosen.add(last);
    const gaps = indices.filter(i => points[i].value === null);
    if (gaps.length) { chosen.add(gaps[0]); chosen.add(gaps.at(-1)!); }
  }
  if (points.length) { chosen.add(0); chosen.add(points.length - 1); }
  return [...chosen].sort((a,b) => a-b).map(i => points[i]);
}

export async function buildArchivedSeries(base: string, target: string, range: ReferenceRange, now: number, archive: ArchiveData) {
  const requested = referenceSpan(range, now), long = range === '5Y' || range === 'Max';
  const { rates, archivedAt, rowsRead } = archive;
  const points: HistoryPoint[] = [];
  for (let at = Date.parse(requested.from); at <= Date.parse(requested.to); at += dayMs) {
    const day = date(at), a = pegPath(base, day), b = pegPath(target, day), fixed = fixedCross(base, target, day);
    const av = a.anchor === 'USD' ? 1 : rates.get(a.anchor)?.get(day);
    const bv = b.anchor === 'USD' ? 1 : rates.get(b.anchor)?.get(day);
    const rate = base === target || fixed ? 1 : av && bv ? bv / av : null;
    const value = base === target ? 1 : fixed?.rate ?? (rate === null ? null : rate * Number(b.numerator * a.denominator) / Number(b.denominator * a.numerator));
    const rules = [...a.rules, ...b.rules];
    points.push({ time: day + 'T00:00:00.000Z', value, carried: false,
      capturedAt: value === null ? null : [archivedAt.get(a.anchor), archivedAt.get(b.anchor)].filter(Boolean).sort().at(-1) ?? new Date(now).toISOString(),
      sourceKey: value === null ? null : `frankfurter-usd-cross:${a.anchor}/${b.anchor}:${rules.map(r => r.version).join(',')}`,
      ...(value === null ? {} : { reference: { policy: base === target ? 'identity' as const : fixed ? 'official-peg' as const : 'frankfurter-usd-cross' as const,
        base: a.anchor, quote: b.anchor, rate: rate!, observedOn: day, ...(rules.length ? { pegRules: rules } : {}) } }) });
  }
  const first = points.findIndex(p => p.value !== null), last = points.findLastIndex(p => p.value !== null);
  const daily = first < 0 ? [] : points.slice(first, last + 1);
  const samples = sampleHistory(daily, requested.group);
  const available = samples.filter(p => p.value !== null);
  const sources = [...new Set(daily.flatMap(p => p.sourceKey === null ? [] : [p.sourceKey]))];
  const detail: HistorySeries['detail'] = long ? { sources, values: daily.map(p => [Date.parse(p.time) / dayMs, p.value, p.sourceKey === null ? -1 : sources.indexOf(p.sourceKey)]) } : undefined;
  const body: ReferenceHistory = { schemaVersion: 1, generatedAt: new Date(now).toISOString(), requested: { ...requested, from: range === 'Max' ? daily[0]?.time.slice(0, 10) ?? requested.to : requested.from },
    series: { base, target, range, points: samples, change: null, ...(detail ? { detail } : {}),
      coverage: { from: available[0]?.time ?? null, to: available.at(-1)?.time ?? null, available: available.length, expected: samples.length } } };
  if (!parseReferenceHistory(body)) throw new Error('Invalid archived series');
  return { body, rowsRead };
}
