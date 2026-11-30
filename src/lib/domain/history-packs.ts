import { isAssetCode, isRecord } from './catalog.ts';
import { isDate, isTimestamp } from './rates.ts';
import { officialPegs, pegPath } from './pegs.ts';
import { referenceSpan } from './reference-history.ts';
import type { ReferenceRange } from './history.ts';

export interface HistoryPack { v: 2; code: string; period: string; values: [string, number][]; fetchedAt: string }
export interface PackIndex { v: 2; code: string; through: number; generatedAt: string; packs: Record<string, string> }
export interface PackBatch { v: 2; period: string; packs: HistoryPack[]; archive?: { complete: boolean; months: number; expected: number } }
export function parseArchiveProgress(value: unknown): PackBatch['archive'] | null {
  if (!isRecord(value) || typeof value.complete !== 'boolean' || !Number.isInteger(value.months) || !Number.isInteger(value.expected)
    || (value.months as number) < 0 || (value.expected as number) < 0 || (value.months as number) > 2000 || (value.expected as number) > 2000) return null;
  return value as unknown as NonNullable<PackBatch['archive']>;
}
export const packRoot = '/history/v2';
export const packTtl = 3_600_000;
export const maxPackBytes = 1_500_000;

export function packPeriod(period: string) {
  const month = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(period);
  const years = /^(\d{4})(?::(\d{4}))?$/.exec(period);
  if (!month && !years) return null;
  const first = Number((month ?? years)![1]), last = Number(years?.[2] ?? first);
  if (first < 1948 || last < first || last > 2100) return null;
  return { first, last, month: !!month, from: month ? period + '-01' : `${first}-01-01`,
    to: month ? `${period}-${new Date(Date.UTC(first, Number(month[2]), 0)).getUTCDate()}` : `${last}-12-31` };
}

export function parseHistoryPack(value: unknown): HistoryPack | null {
  if (!isRecord(value) || value.v !== 2 || !isAssetCode(value.code) || typeof value.period !== 'string' || !isTimestamp(value.fetchedAt) || !Array.isArray(value.values)) return null;
  const period = packPeriod(value.period);
  if (!period || value.values.length > (period.month ? 31 : (period.last - period.first + 1) * 366)) return null;
  let previous = '';
  for (const point of value.values) {
    if (!Array.isArray(point) || point.length !== 2 || !isDate(point[0]) || point[0] <= previous || point[0] < period.from || point[0] > period.to
      || typeof point[1] !== 'number' || !Number.isFinite(point[1]) || point[1] <= 0) return null;
    previous = point[0];
  }
  return value as unknown as HistoryPack;
}

export function parsePackIndex(value: unknown): PackIndex | null {
  if (!isRecord(value) || value.v !== 2 || !isAssetCode(value.code) || !Number.isInteger(value.through) || (value.through as number) < 1948
    || (value.through as number) > 2099 || !isTimestamp(value.generatedAt) || !isRecord(value.packs) || Object.keys(value.packs).length > 160) return null;
  for (const [period, hash] of Object.entries(value.packs)) {
    const span = packPeriod(period);
    if (!span || span.month || span.last > (value.through as number) || typeof hash !== 'string' || !/^[a-f0-9]{64}$/.test(hash)) return null;
  }
  return value as unknown as PackIndex;
}

export function historyRequest(request: string, now = Date.now()) {
  const url = new URL(request, 'https://noat.invalid'), p = url.searchParams;
  const base = p.get('base'), targets = (p.get('symbols') ?? p.get('target') ?? '').split(','), range = p.get('range') ?? '7D', preview = p.has('symbols');
  if (!isAssetCode(base) || !targets.length || targets.length > 50 || !targets.every(isAssetCode) || new Set(targets).size !== targets.length
    || !(preview ? ['7D','1M','5Y'] : ['7D','1M','1Y','5Y','Max']).includes(range) || (!preview && targets.length !== 1)) throw new Error('Invalid history request');
  const span = referenceSpan(range as ReferenceRange, now);
  const boundaries = [span.from, ...officialPegs.flatMap(rule => [rule.effectiveFrom, ...(rule.effectiveTo ? [rule.effectiveTo] : [])]).filter(at => at >= span.from && at <= span.to)];
  const codes = [...new Set(boundaries.flatMap(at => [base, ...targets].map(code => pegPath(code, at).anchor)))].filter(code => code !== 'USD').sort();
  return { base, targets, range: range as ReferenceRange, preview, codes, span };
}

/** Whole completed years are reusable; short current-year views only need month packs. */
export function historyPeriods(range: ReferenceRange, now = Date.now()) {
  const { from, to } = referenceSpan(range, now), current = Number(to.slice(0,4));
  const periods: string[] = [];
  if (range === 'Max') periods.push(`1948:${current - 1}`);
  else if (range === '5Y') periods.push(`${current - 5}:${current - 1}`);
  else for (let year = Number(from.slice(0,4)); year < current; year++) periods.push(String(year));
  if (range === '7D' || range === '1M') {
    let month = Number(from.slice(0,4)) < current ? 1 : Number(from.slice(5,7));
    for (; month <= Number(to.slice(5,7)); month++) periods.push(`${current}-${String(month).padStart(2,'0')}`);
  } else periods.push(String(current));
  return periods;
}

export function staticPackPath(code: string, period: string, hash: string) {
  if (!isAssetCode(code) || !packPeriod(period) || !/^[a-f0-9]{64}$/.test(hash)) throw new Error('Invalid pack path');
  return `${packRoot}/packs/${code}/${period.replace(':','-')}.${hash}.json`;
}
