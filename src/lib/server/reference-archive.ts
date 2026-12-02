import type { RateDatabase, RateStatement } from './database.ts';
import { isRecord, type Asset } from '../domain/catalog.ts';
import { activePeg, officialPegs } from '../domain/pegs.ts';
import { isDate } from '../domain/rates.ts';
import evidence from '../../../data/provider-catalog.json' with { type: 'json' };

export const archivePolicy = 'frankfurter-usd-v1';
export const archiveStart = '1948-06';
export type DailyValue = [date: string, usdRate: number];
const symbols = new Map(evidence.assets.map(asset => [asset.code, asset.sourceSymbol]));
const codes = new Map(evidence.assets.map(asset => [asset.sourceSymbol, asset.code]));
export const monthAfter = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7);
export const monthEnd = (month: string) => new Date(Date.parse(monthAfter(month) + '-01') - 86_400_000).toISOString().slice(0, 10);

export function archiveCodes(catalog: readonly Pick<Asset, 'code'>[], month: string) {
  const wanted = new Set([...catalog.map(a => a.code), ...officialPegs.map(p => p.anchor)]);
  // Fetch a direct currency only for periods not wholly covered by a verified peg.
  return [...wanted].filter(code => code !== 'USD' && symbols.has(code)
    && !(activePeg(code, month + '-01') && activePeg(code, month + '-01') === activePeg(code, monthEnd(month)))).sort();
}

export function packMonth(input: unknown, month: string, wanted: readonly string[], today: string): Map<string, DailyValue[]> {
  if (!Array.isArray(input) || input.length > 10_000) throw new Error('Invalid archive response');
  const allowed = new Set(wanted), result = new Map<string, Map<string, number>>();
  for (const row of input) {
    if (!isRecord(row) || row.base !== 'USD' || typeof row.quote !== 'string' || !isDate(row.date)
      || typeof row.rate !== 'number' || !Number.isFinite(row.rate) || row.rate <= 0 || row.date > today) throw new Error('Invalid archive observation');
    const code = codes.get(row.quote);
    if (!code || !allowed.has(code)) throw new Error('Unexpected archive asset');
    // Frankfurter can include a leading prior observation; its own month owns it.
    if (row.date.slice(0, 7) !== month || activePeg(code, row.date)) continue;
    const dates = result.get(code) ?? new Map<string, number>();
    if (dates.has(row.date) && dates.get(row.date) !== row.rate) throw new Error('Conflicting archive observation');
    dates.set(row.date, row.rate); result.set(code, dates);
  }
  return new Map([...result].map(([code, dates]) => [code, [...dates].sort(([a], [b]) => a.localeCompare(b))]));
}

class ProviderError extends Error {
  readonly retryAt: number;
  constructor(message: string, retryAt: number) { super(message); this.retryAt = retryAt; }
}
export async function fetchMonth(month: string, wanted: readonly string[], now: number, http: typeof fetch = fetch) {
  const today = new Date(now).toISOString().slice(0, 10);
  const url = new URL('https://api.frankfurter.dev/v2/rates');
  url.search = new URLSearchParams({ base: 'USD', quotes: wanted.map(code => symbols.get(code)!).join(','), from: month + '-01', to: monthEnd(month) < today ? monthEnd(month) : today }).toString();
  const response = await http(url, { signal: AbortSignal.timeout(30_000), headers: { Accept: 'application/x-ndjson' }, redirect: 'manual' });
  if (!response.ok) {
    const retry = response.headers.get('Retry-After');
    const at = retry && /^\d+$/.test(retry) ? now + Number(retry) * 1000 : Date.parse(retry ?? '');
    await response.body?.cancel();
    throw new ProviderError(`Frankfurter HTTP ${response.status}`, Number.isFinite(at) ? Math.max(now + 60_000, at) : now + (response.status === 429 ? 3_600_000 : 60_000));
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty archive response');
  let text = '', bytes = 0; const decoder = new TextDecoder();
  while (true) {
    const part = await reader.read(); if (part.done) break;
    bytes += part.value.byteLength;
    if (bytes > 2_000_000) { await reader.cancel(); throw new Error('Archive response too large'); }
    text += decoder.decode(part.value, { stream: true });
  }
  text += decoder.decode();
  const rows: unknown = text.trimStart().startsWith('[') ? JSON.parse(text) : text.split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
  return packMonth(rows, month, wanted, today);
}

async function hash(value: string) {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)))].map(v => v.toString(16).padStart(2, '0')).join('');
}

export interface ArchiveResult { status: 'imported' | 'skipped' | 'busy' | 'paused'; month: string; observations?: number; changed?: number; bytes?: number; rowsRead?: number; rowsWritten?: number }
export async function importMonth(db: RateDatabase, catalog: readonly Pick<Asset, 'code'>[], month: string,
  options: { force?: boolean; now?: number; http?: typeof fetch } = {}): Promise<ArchiveResult> {
  const now = options.now ?? Date.now(), today = new Date(now).toISOString().slice(0, 10);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < archiveStart || month > today.slice(0, 7)) throw new Error('Invalid archive month');
  if (!options.force && await db.prepare('SELECT month FROM reference_imports WHERE month = ?').bind(month).first()) return { status: 'skipped', month };
  const owner = crypto.randomUUID();
  const lease = await db.prepare('UPDATE reference_sync SET lease_owner = ?, lease_until = ? WHERE id = 1 AND lease_until <= ? AND retry_at <= ?')
    .bind(owner, now + 120_000, now, now).run();
  if (!lease.meta.changes) return { status: 'busy', month };
  try {
    const size = await db.prepare('SELECT id FROM reference_sync WHERE id=1').run();
    if (size.meta.size_after > 350_000_000) return { status: 'paused', month, bytes: size.meta.size_after };
    const wanted = archiveCodes(catalog, month);
    const packs = await fetchMonth(month, wanted, now, options.http);
    const previous = await db.prepare('SELECT asset_code, content_hash FROM reference_months WHERE month = ?').bind(month).all<{ asset_code: string; content_hash: string }>();
    const hashes = new Map(previous.results.map(row => [row.asset_code, row.content_hash]));
    const changed: { code: string; json: string; hash: string; values: DailyValue[] }[] = [];
    for (const [code, values] of packs) {
      const json = JSON.stringify(values), digest = await hash(json);
      if (digest !== hashes.get(code)) changed.push({ code, json, hash: digest, values });
    }
    // A completed response may remove earlier observations in a revision.
    const emptyHash = await hash('[]');
    for (const code of wanted) if (!packs.has(code) && hashes.has(code) && hashes.get(code) !== emptyHash) changed.push({ code, json: '[]', hash: emptyHash, values: [] });
    const at = new Date(now).toISOString(), year = month.slice(0, 4);
    const statements: RateStatement[] = [];
    let rowsRead = previous.meta.rows_read;
    // Every mutation is fenced by the lease, including the completion marker.
    const fence = 'EXISTS (SELECT 1 FROM reference_sync WHERE id = 1 AND lease_owner = ?)';
    for (let offset = 0; offset < changed.length; offset += 20) {
      const group = changed.slice(offset, offset + 20);
      // Read indexed monthly packs, not one database row per expanded observation.
      // Chunking bounds each response to 240 packs and stays below SQL bind limits.
      const stored = await db.prepare(`SELECT asset_code,month,observations_json FROM reference_months
        WHERE asset_code IN (${group.map(() => '?').join(',')}) AND month >= ? AND month <= ? ORDER BY asset_code,month LIMIT ?`)
        .bind(...group.map(pack => pack.code), year + '-01', year + '-12', group.length * 12)
        .all<{ asset_code: string; month: string; observations_json: string }>();
      rowsRead += stored.meta.rows_read;
      const years = new Map(group.map(pack => [pack.code, [...pack.values]]));
      for (const row of stored.results) {
        if (row.month === month) continue; // Replace this month, including removals.
        if (row.observations_json.length > 8_192) throw new Error('Invalid stored archive month');
        const values: unknown = JSON.parse(row.observations_json);
        if (!Array.isArray(values) || values.length > 31 || values.some(value => !Array.isArray(value) || value.length !== 2
          || !isDate(value[0]) || value[0].slice(0, 7) !== row.month
          || typeof value[1] !== 'number' || !Number.isFinite(value[1]) || value[1] <= 0)) throw new Error('Invalid stored archive month');
        years.get(row.asset_code)!.push(...values as DailyValue[]);
      }
      for (const pack of group) {
        const annual = years.get(pack.code)!.sort(([a], [b]) => a.localeCompare(b));
        statements.push(db.prepare(`INSERT INTO reference_months(asset_code,month,policy,observations_json,content_hash,fetched_at)
          SELECT ?,?,?,?,?,? WHERE ${fence} ON CONFLICT(asset_code,month) DO UPDATE SET observations_json=excluded.observations_json,content_hash=excluded.content_hash,fetched_at=excluded.fetched_at`)
          .bind(pack.code, month, archivePolicy, pack.json, pack.hash, at, owner));
        // The lease protects this read/merge; a takeover fences out every write.
        // Both packs still commit together, so readers never see a partial revision.
        statements.push(db.prepare(`INSERT INTO reference_years(asset_code,year,observations_json,fetched_at)
          SELECT ?,?,?,? WHERE ${fence} ON CONFLICT(asset_code,year) DO UPDATE SET observations_json=excluded.observations_json,fetched_at=excluded.fetched_at`)
          .bind(pack.code, year, JSON.stringify(annual), at, owner));
      }
    }
    const observations = [...packs.values()].reduce((n, values) => n + values.length, 0);
    statements.push(db.prepare(`INSERT INTO reference_imports(month,fetched_at,observations,assets) SELECT ?,?,?,? WHERE ${fence}
      ON CONFLICT(month) DO UPDATE SET fetched_at=excluded.fetched_at,observations=excluded.observations,assets=excluded.assets`).bind(month, at, observations, packs.size, owner));
    statements.push(db.prepare('UPDATE reference_sync SET revision=revision+?,last_success_at=?,failures=0,last_error=NULL,retry_at=0 WHERE id=1 AND lease_owner=?')
      .bind(Number(changed.length > 0), at, owner));
    const result = await db.batch(statements);
    if (!result.at(-1)?.meta.changes) throw new Error('Archive lease lost');
    return { status: 'imported', month, observations, changed: changed.length,
      bytes: result.at(-1)?.meta.size_after, rowsRead: result.reduce((n, r) => n + r.meta.rows_read, rowsRead), rowsWritten: result.reduce((n, r) => n + r.meta.rows_written, 0) };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Archive import failed';
    await db.prepare('UPDATE reference_sync SET failures=failures+1,last_error=?,retry_at=? WHERE id=1 AND lease_owner=?')
      .bind(message.slice(0, 180), error instanceof ProviderError ? error.retryAt : now + 60_000, owner).run();
    throw error;
  } finally {
    await db.prepare('UPDATE reference_sync SET lease_owner=NULL,lease_until=0 WHERE id=1 AND lease_owner=?').bind(owner).run();
  }
}

/** Reconcile recent revisions once per day, plus one older month on a rolling pass. */
export async function refreshArchive(db: RateDatabase, catalog: readonly Pick<Asset, 'code'>[], now = Date.now(), http: typeof fetch = fetch) {
  const today = new Date(now).toISOString().slice(0, 10);
  const state = await db.prepare('SELECT maintenance_day,reconcile_month,lease_until,retry_at FROM reference_sync WHERE id=1')
    .first<{maintenance_day:string|null;reconcile_month:string;lease_until:number;retry_at:number}>();
  if (!state || state.maintenance_day === today || state.lease_until > now || state.retry_at > now) return;
  const first = new Date(now - 45 * 86400000).toISOString().slice(0, 7), last = today.slice(0, 7);
  const months: string[] = [];
  for (let month = first; month <= last; month = monthAfter(month)) months.push(month);
  const old = state.reconcile_month < first ? state.reconcile_month : archiveStart;
  const exists = await db.prepare('SELECT month FROM reference_imports WHERE month=?').bind(old).first();
  if (exists) months.push(old);
  for (const month of months) {
    const done = await db.prepare('SELECT fetched_at FROM reference_imports WHERE month=?').bind(month).first<{fetched_at:string}>();
    if (done?.fetched_at.slice(0, 10) === today) continue;
    const result = await importMonth(db, catalog, month, { now, http, force: true });
    if (result.status !== 'imported') return;
  }
  await db.prepare('UPDATE reference_sync SET maintenance_day=?,reconcile_month=? WHERE id=1 AND lease_until<=?')
    .bind(today, exists ? monthAfter(old) : old, now).run();
}
