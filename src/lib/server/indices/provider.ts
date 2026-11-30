import { isIndexDate } from '../../domain/indices.ts';
import type { IndexDataset, StoredIndex } from './store.ts';

export interface IndexObservation { code: string; date: string; value: number | null }
export interface IndexSlice { start: string; end: string; observations: IndexObservation[] }
// The public provider URL is fixed; callers never supply a host or arbitrary series expression.
const endpoint = 'https://data-api.ecb.europa.eu/service/data/EXR/D.E03..EN00.A';
const MAX_CSV_BYTES = 12 * 1024 * 1024;
function csvRows(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === '"') {
      if (quoted && text[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (character === ',' || character === '\n')) {
      row.push(field.replace(/\r$/, '')); field = '';
      if (character === '\n') { if (row.some(value => value)) rows.push(row); row = []; }
    } else field += character;
  }
  if (quoted) throw new Error('Incomplete ECB CSV');
  if (field || row.length) { row.push(field.replace(/\r$/, '')); rows.push(row); }
  return rows;
}
export function parseIndexCsv(text: string, start: string, end: string): IndexSlice {
  if (text.length > MAX_CSV_BYTES || !isIndexDate(start) || !isIndexDate(end) || start > end) throw new Error('Invalid ECB response bounds');
  const rows = csvRows(text.replace(/^\uFEFF/, ''));
  const header = rows.shift() ?? [];
  const required = ['KEY', 'FREQ', 'CURRENCY', 'CURRENCY_DENOM', 'EXR_TYPE', 'EXR_SUFFIX', 'TIME_PERIOD', 'OBS_VALUE', 'OBS_STATUS', 'UNIT_INDEX_BASE', 'UNIT'];
  if (required.some(name => !header.includes(name)) || rows.length > 35_000 || !rows.length) throw new Error('Unexpected ECB CSV schema');
  const seen = new Set<string>();
  const observations = rows.map(row => {
    const field = (name: string) => row[header.indexOf(name)]?.trim();
    const code = field('CURRENCY_DENOM')!, date = field('TIME_PERIOD')!, raw = field('OBS_VALUE')!;
    if (row.length !== header.length || !/^[A-Z]{3}$/.test(code) || field('KEY') !== `EXR.D.E03.${code}.EN00.A`
      || field('FREQ') !== 'D' || field('CURRENCY') !== 'E03' || field('EXR_TYPE') !== 'EN00' || field('EXR_SUFFIX') !== 'A'
      || field('UNIT_INDEX_BASE') !== '99Q1=100' || field('UNIT') !== 'POINTS'
      || !isIndexDate(date) || date < start || date > end) throw new Error('Unexpected ECB observation');
    const key = `${code}:${date}`;
    if (seen.has(key)) throw new Error('Duplicate ECB observation');
    seen.add(key);
    const value = raw === '' ? null : Number(raw);
    if (value !== null && (!Number.isFinite(value) || value <= 0 || field('OBS_STATUS') === 'M')) throw new Error('Invalid ECB index value');
    return { code, date, value };
  });
  if (!observations.some(point => point.value !== null)) throw new Error('ECB response has no numeric observations');
  return { start, end, observations };
}
export async function fetchIndexSlice(start: string, end: string, request: typeof fetch = fetch): Promise<IndexSlice> {
  const url = new URL(endpoint);
  url.search = new URLSearchParams({ format: 'csvdata', startPeriod: start, endPeriod: end }).toString();
  // Reject redirects through the status check without following them to another host.
  const response = await request(url, { headers: { Accept: 'text/csv' }, signal: AbortSignal.timeout(60_000), redirect: 'manual' });
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > MAX_CSV_BYTES) throw new Error('ECB request unavailable');
  const reader = response.body.getReader(), chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) {
      const result = await reader.read(); if (result.done) break;
      length += result.value.byteLength;
      if (length > MAX_CSV_BYTES) { await reader.cancel(); throw new Error('ECB response too large'); }
      chunks.push(result.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return parseIndexCsv(new TextDecoder().decode(bytes), start, end);
}
export function mergeIndexSlice(dataset: IndexDataset, slice: IndexSlice, fetchedAt: string): IndexDataset {
  const series = new Map(dataset.series.map(series => [series.code, { ...series, points: new Map(series.points) }]));
  const names = new Intl.DisplayNames(['en-GB'], { type: 'currency' });
  // This is a complete bounded date-range response, not an incremental event feed.
  // Missing rows inside a returned series' range withdraw previously stored observations too.
  for (const code of new Set(slice.observations.map(point => point.code))) {
    for (const date of series.get(code)?.points.keys() ?? []) if (date >= slice.start && date <= slice.end) series.get(code)!.points.delete(date);
  }
  for (const observation of slice.observations) {
    let saved = series.get(observation.code);
    if (!saved) {
      saved = { code: observation.code, name: names.of(observation.code) ?? observation.code,
        flag: observation.code === 'EUR' ? 'EU' : observation.code.slice(0, 2), key: `EXR.D.E03.${observation.code}.EN00.A`, points: new Map() };
      series.set(observation.code, saved);
    }
    // Explicit missing observations withdraw any old value; never carry it forward.
    if (observation.value === null) saved.points.delete(observation.date);
    else saved.points.set(observation.date, observation.value);
  }
  return { fetchedAt, series: [...series.values()].map(series => ({ ...series, points: [...series.points].sort((a, b) => a[0].localeCompare(b[0])) } as StoredIndex)) };
}
