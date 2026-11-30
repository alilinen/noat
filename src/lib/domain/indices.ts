import { isRecord } from './catalog.ts';

export const INDEX_PERIODS = ['1M', '3M', '6M', '1Y', '5Y'] as const;
export type IndexPeriod = typeof INDEX_PERIODS[number];
export type IndexPoint = [string, number];
export interface IndexCurrencySummary {
  code: string; name: string; flag: string; key: string;
  date: string; value: number; change: number | null; low: number | null; high: number | null;
  spark: IndexPoint[];
}
interface IndexResponse {
  schemaVersion: 1; source: 'ECB'; base: '1999 Q1 = 100';
  fetchedAt: string; latestDate: string; period: IndexPeriod;
}
export interface IndexSummary extends IndexResponse { currencies: IndexCurrencySummary[] }
export interface IndexHistory extends IndexResponse { series: { code: string; points: IndexPoint[] }[] }
export function isIndexPeriod(value: unknown): value is IndexPeriod {
  return typeof value === 'string' && (INDEX_PERIODS as readonly string[]).includes(value);
}
export function isIndexDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function indexPeriodStart(latest: string, period: IndexPeriod): string {
  const end = new Date(latest + 'T00:00:00Z'), day = end.getUTCDate();
  end.setUTCDate(1);
  if (period.endsWith('Y')) end.setUTCFullYear(end.getUTCFullYear() - parseInt(period));
  else end.setUTCMonth(end.getUTCMonth() - parseInt(period));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
  end.setUTCDate(Math.min(day, last));
  return end.toISOString().slice(0, 10);
}
export function validIndexPoints(value: unknown, limit = 1900): value is IndexPoint[] {
  if (!Array.isArray(value) || value.length > limit) return false;
  return value.every((point, i) => Array.isArray(point) && point.length === 2 && isIndexDate(point[0])
    && typeof point[1] === 'number' && Number.isFinite(point[1]) && point[1] > 0
    && (!i || value[i - 1][0] < point[0]));
}
function validResponse(value: unknown, period?: IndexPeriod): value is Record<string, unknown> & IndexResponse {
  return isRecord(value) && value.schemaVersion === 1 && value.source === 'ECB' && value.base === '1999 Q1 = 100'
    && typeof value.fetchedAt === 'string' && Number.isFinite(Date.parse(value.fetchedAt))
    && isIndexDate(value.latestDate) && isIndexPeriod(value.period) && (!period || value.period === period);
}
const code = (value: unknown): value is string => typeof value === 'string' && /^[A-Z]{3}$/.test(value);
const nullable = (value: unknown) => value === null || typeof value === 'number' && Number.isFinite(value);
export function parseIndexSummary(value: unknown, period?: IndexPeriod): IndexSummary | null {
  if (!validResponse(value, period) || !Array.isArray(value.currencies) || value.currencies.length > 80 || !value.currencies.length) return null;
  if (!value.currencies.every(currency => isRecord(currency) && code(currency.code)
    && typeof currency.name === 'string' && currency.name.length > 0 && currency.name.length <= 100
    && typeof currency.flag === 'string' && /^[A-Z]{2}$/.test(currency.flag)
    && currency.key === `EXR.D.E03.${currency.code}.EN00.A`
    && isIndexDate(currency.date) && currency.date <= value.latestDate
    && typeof currency.value === 'number' && Number.isFinite(currency.value) && currency.value > 0
    && nullable(currency.change) && nullable(currency.low) && nullable(currency.high)
    && validIndexPoints(currency.spark, 40) && currency.spark.every(point => point[0] <= value.latestDate))) return null;
  if (new Set(value.currencies.map(currency => currency.code)).size !== value.currencies.length) return null;
  return value as unknown as IndexSummary;
}
export function parseIndexHistory(value: unknown, period?: IndexPeriod, codes?: readonly string[]): IndexHistory | null {
  if (!validResponse(value, period) || !Array.isArray(value.series) || !value.series.length || value.series.length > 8) return null;
  if (!value.series.every(series => isRecord(series) && code(series.code) && validIndexPoints(series.points)
    && series.points.every(point => point[0] >= indexPeriodStart(value.latestDate, value.period) && point[0] <= value.latestDate))) return null;
  const actual = new Set(value.series.map(series => series.code));
  if (actual.size !== value.series.length || codes && (codes.length !== actual.size || codes.some(code => !actual.has(code)))) return null;
  return value as unknown as IndexHistory;
}
