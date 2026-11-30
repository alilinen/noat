import type { IndexHistory, IndexPeriod, IndexPoint } from './indices.ts';

export const INDEX_VIEWS = ['trend', 'balance', 'range', 'pulse'] as const;
export type IndexView = typeof INDEX_VIEWS[number];
export interface IndexLine { code: string; original: IndexPoint[]; points: IndexPoint[] }
export const pointTime = (date: string) => Date.parse(`${date}T12:00:00Z`);
export const indexNumber = (n: number) => n.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const signedIndex = (n: number) => `${n >= 0 ? '+' : '−'}${indexNumber(Math.abs(n))}`;
export const indexDate = (date: string | number, year = false) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(date));
export const percentTick = (n: number) => `${n < 0 ? '−' : n > 0 ? '+' : ''}${Number(Math.abs(n).toFixed(2))}%`;
export function commonIndexLines(history: IndexHistory | null, codes: string[]): IndexLine[] {
  if (!history || !codes.length) return [];
  const selected = codes.map(code => history.series.find(s => s.code === code));
  if (selected.some(s => !s?.points.length)) return [];
  let dates = new Set(selected[0]!.points.map(p => p[0]));
  for (const series of selected.slice(1)) { const own = new Set(series!.points.map(p => p[0])); dates = new Set([...dates].filter(date => own.has(date))); }
  if (dates.size < 2) return [];
  return selected.map(s => {
    const points = s!.points.filter(p => dates.has(p[0]));
    return { code: s!.code, original: points, points: points.map(([date, value]) => [date, value / points[0][1] * 100]) };
  });
}
export function selectedIndexStats(lines: IndexLine[], bounds: [number, number] | null) {
  if (!bounds) return [];
  return lines.flatMap(series => {
    const points = series.points.filter(([date]) => pointTime(date) >= bounds[0] && pointTime(date) <= bounds[1]);
    if (points.length < 2) return [];
    return [{ code: series.code, change: (points.at(-1)![1] / points[0][1] - 1) * 100, low: Math.min(...points.map(p => p[1])), high: Math.max(...points.map(p => p[1])) }];
  });
}
export function nearestIndex(times: number[], time: number) { return times.reduce((best, value, i) => Math.abs(value - time) < Math.abs(times[best] - time) ? i : best, 0); }
export function snapIndexSelection(bounds: [number, number] | null, times: number[]): [number, number] | null {
  if (!bounds || times.length < 2 || !bounds.every(Number.isFinite)) return null;
  let start = nearestIndex(times, Math.min(...bounds)), end = nearestIndex(times, Math.max(...bounds));
  if (start === end) { if (end < times.length - 1) end++; else start--; }
  return [times[start], times[end]];
}
export function strengthStats(series: IndexLine) {
  const values = series.points.map(([date, value]) => ({ date, value: value - 100 }));
  return { code: series.code, first: values[0], latest: values.at(-1)!, low: values.reduce((a, b) => a.value <= b.value ? a : b), high: values.reduce((a, b) => a.value >= b.value ? a : b) };
}
export function scaleLimit(value: number) {
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(value, .1)));
  return Math.ceil(Math.max(value, .1) / magnitude * 2) / 2 * magnitude;
}
export function pulseData(selected: IndexLine[], period: IndexPeriod) {
  const unit = period === '1M' ? 'Daily' : period === '3M' ? 'Weekly' : period === '5Y' ? 'Quarterly' : 'Monthly';
  const key = (date: string) => {
    if (unit === 'Daily') return date;
    if (unit === 'Monthly') return date.slice(0, 7);
    if (unit === 'Quarterly') return `${date.slice(0, 4)}-${Math.floor((Number(date.slice(5, 7)) - 1) / 3)}`;
    const monday = new Date(pointTime(date)); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return monday.toISOString().slice(0, 10);
  };
  const dates = selected[0]?.original.map(p => p[0]) ?? [];
  const ends = dates.map((_, i) => i).filter(i => i > 0 && (i === dates.length - 1 || key(dates[i]) !== key(dates[i + 1])));
  const rows = selected.map(s => ({ code: s.code, cells: ends.map((end, i) => {
    const from = s.original[i === 0 ? 0 : ends[i - 1]], to = s.original[end];
    return { code: s.code, from: from[0], to: to[0], value: (to[1] / from[1] - 1) * 100, partial: unit !== 'Daily' && (i === 0 || i === ends.length - 1), id: `${s.code}|${to[0]}` };
  }) }));
  return { unit, rows, bound: scaleLimit(Math.max(0, ...rows.flatMap(s => s.cells.map(c => Math.abs(c.value))))) };
}
export function pulseLabel(date: string, unit: string) {
  if (unit === 'Quarterly') return `Q${Math.ceil(Number(date.slice(5, 7)) / 3)} ’${date.slice(2, 4)}`;
  if (unit === 'Monthly') return new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(new Date(date));
  return indexDate(date);
}
