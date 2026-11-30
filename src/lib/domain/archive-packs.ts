import { isAssetCode, isRecord } from './catalog.ts';
import { isDate, isTimestamp } from './rates.ts';
import { buildArchivedSeries, referenceSpan, type ArchiveData } from './reference-history.ts';
import type { PreviewBatch, ReferenceRange, ReferenceHistory } from './history.ts';

export async function unpackHistory(input: unknown): Promise<PreviewBatch | ReferenceHistory> {
  if (!isRecord(input) || input.v !== 1 || !isAssetCode(input.base) || !Array.isArray(input.targets) || !input.targets.length || input.targets.length > 50
    || !input.targets.every(isAssetCode) || !['7D','1M','1Y','5Y','Max'].includes(String(input.range)) || !isTimestamp(input.generatedAt)
    || !Array.isArray(input.rows) || input.rows.length > 2000 || typeof input.preview !== 'boolean') throw new Error('Invalid stored archive');
  const range = input.range as ReferenceRange, at = Date.parse(input.generatedAt), span = referenceSpan(range, at);
  if (new Set(input.targets).size !== input.targets.length || (input.preview ? !['7D','1M','5Y'].includes(range) : input.targets.length !== 1)) throw new Error('Invalid archive targets');
  const archive: ArchiveData = { rates: new Map(), archivedAt: new Map(), rowsRead: 0 };
  for (const row of input.rows) {
    if (!Array.isArray(row) || row.length !== 3 || !isAssetCode(row[0]) || typeof row[1] !== 'string' || row[1].length > 1500000 || !isTimestamp(row[2]) || row[2] > input.generatedAt) throw new Error('Invalid stored pack');
    const values: unknown = JSON.parse(row[1]);
    if (!Array.isArray(values) || values.length > 366 * 153) throw new Error('Invalid stored observations');
    const dates = archive.rates.get(row[0]) ?? new Map<string, number>();
    for (const value of values) {
      if (!Array.isArray(value) || value.length !== 2 || !isDate(value[0]) || typeof value[1] !== 'number' || !Number.isFinite(value[1]) || value[1] <= 0) throw new Error('Invalid stored value');
      if (value[0] >= span.from && value[0] <= span.to) dates.set(value[0], value[1]);
    }
    archive.rates.set(row[0], dates);
    if (values.length && row[2] > (archive.archivedAt.get(row[0]) ?? '')) archive.archivedAt.set(row[0], row[2]);
  }
  const series: Record<string, ReferenceHistory> = {};
  for (const target of input.targets) {
    const result = await buildArchivedSeries(input.base, target, range, at, archive);
    series[target] = { ...result.body, ...(isRecord(input.archive) ? { archive: input.archive as unknown as NonNullable<ReferenceHistory['archive']> } : {}) };
  }
  return input.preview ? { schemaVersion: 1, base: input.base, range: range as PreviewBatch['range'], generatedAt: input.generatedAt, series } : series[input.targets[0]];
}
