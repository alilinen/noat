import { isRecord } from '../domain/catalog';
import { parseIndexSummary, parseIndexHistory, type IndexSummary, type IndexHistory, type IndexPeriod } from '../domain/indices';
import { publicRecords, type RecordWrite } from './public-records';

const cache = publicRecords({ name: 'indices', legacyKey: 'noat-public-indices-v1', maxEntries: 100,
  maxBytes: 5 * 1024 * 1024, maxEntryBytes: 5 * 1024 * 1024,
  validKey: key => /^(summary:(1M|3M|6M|1Y|5Y)|history:(1M|3M|6M|1Y|5Y):[A-Z]{3})$/.test(key),
  legacy(value) {
    if (value === undefined) return [];
    if (!isRecord(value) || value.schemaVersion !== 1 || !isRecord(value.entries) || Object.keys(value.entries).length > 100) throw new Error('Unsupported indices cache');
    return Object.entries(value.entries).map(([key, entry]) => {
      if (!isRecord(entry) || !isRecord(entry.data) || typeof entry.data.fetchedAt !== 'string') throw new Error('Invalid saved index');
      return { key, data: entry.data, fetchedAt: entry.savedAt as number, revision: Date.parse(entry.data.fetchedAt) };
    });
  }
});
export async function readIndexSummary(period: IndexPeriod) {
  const [entry] = await cache.read([`summary:${period}`]);
  if (!entry) return null;
  const result = parseIndexSummary(entry.data, period); if (!result) throw new Error('Invalid saved index summary'); return result;
}
export async function readIndexHistories(period: IndexPeriod, codes: string[]) {
  const entries = await cache.read(codes.map(code => `history:${period}:${code}`));
  return entries.flatMap((entry, i) => {
    if (!entry) return [];
    const result = parseIndexHistory(entry.data, period, [codes[i]]); if (!result) throw new Error('Invalid saved index history'); return [result];
  });
}
export async function saveIndexSummary(data: IndexSummary) {
  if (!parseIndexSummary(data)) throw new Error('Invalid indices');
  await cache.save([{ key: `summary:${data.period}`, data, fetchedAt: Date.now(), revision: Date.parse(data.fetchedAt) }]);
}
export async function saveIndexHistory(data: IndexHistory) {
  if (!parseIndexHistory(data)) throw new Error('Invalid indices');
  const fetchedAt = Date.now(), revision = Date.parse(data.fetchedAt);
  const writes: RecordWrite[] = data.series.map(series => ({ key: `history:${data.period}:${series.code}`, data: { ...data, series: [series] }, fetchedAt, revision }));
  await cache.save(writes);
}
