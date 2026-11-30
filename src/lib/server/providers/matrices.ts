import type { KeyValueStore } from '../database.ts';
import { activePeg, officialPegs, validatePegRegister } from '../../domain/pegs.ts';
import evidence from '../../../../data/provider-catalog.json' with { type: 'json' };
import { isRecord, pocketAssets, type Asset, type Source } from '../../domain/catalog.ts';
import { isDate, type MarketQuote } from '../../domain/rates.ts';

const day = 86_400_000;
const metadata = new Map(evidence.assets.map(asset => [asset.code, asset]));
if (!validatePegRegister(officialPegs, new Set(metadata.keys()))) throw new TypeError('Unknown peg anchor or asset');
const dailySymbols = new Map(evidence.assets.map(asset => [asset.sourceSymbol, asset.code]));
const hourlySymbols = new Map(evidence.assets.flatMap(asset => asset.oxrCandidateSymbol ? [[asset.oxrCandidateSymbol, asset.code] as const] : []));
const symbols = new Map(pocketAssets.map(asset => [asset.code, asset.symbol]));
type PollStorage = Pick<KeyValueStore, 'get' | 'put'>;
interface Budget { month: string; requests: number; retries: number; slot: number; next: number }

export function observedCatalog(current: Asset[], candidates: readonly MarketQuote[], verifiedCodes: Iterable<string>): Asset[] {
  if (!candidates.length) return current;
  const live = new Set(verifiedCodes);
  const assets = new Map(current.map(asset => [asset.code, asset]));
  let changed = false;
  function include(code: string, source: Source) {
    const info = metadata.get(code);
    if (!info) return;
    const previous = assets.get(code);
    const sources = new Set(previous?.sources);
    sources.add(source);
    if (code !== 'USD' && live.has(code)) sources.add('finnhub');
    const intraday = sources.has('finnhub') || sources.has('oxr');
    if (previous && sources.size === previous.sources.length && previous.history.intraday === intraday) return;
    const asset: Asset = previous ?? {
      code, name: info.name, symbol: symbols.get(code) ?? code,
      type: info.group === 'crypto' ? 'crypto' : 'fiat', precision: info.minorUnits ?? 8,
      sources: [], history: { intraday: false, reference: true }
    };
    assets.set(code, { ...asset, sources: [...sources], history: { ...asset.history, intraday } });
    changed = true;
  }
  for (const quote of candidates) {
    if (quote.source === 'finnhub' && !live.has(quote.assetCode)) continue;
    include(quote.assetCode, quote.source);
  }
  include('USD', 'identity');
  return changed ? [...assets.values()].sort((a, b) => a.code.localeCompare(b.code, 'en')) : current;
}

export function catalogWithPegs(current: Asset[], at: string): Asset[] {
  const assets = new Map(current.map(asset => [asset.code, asset]));
  let changed = false;
  for (const code of new Set(officialPegs.map(rule => rule.assetCode))) {
    if (!activePeg(code, at)) continue;
    const info = metadata.get(code);
    const previous = assets.get(code);
    if (!info || previous?.sources.includes('official-peg')) continue;
    assets.set(code, previous ? { ...previous, sources: [...previous.sources, 'official-peg'] } : {
      code, name: info.name, symbol: code, type: 'fiat', precision: info.minorUnits ?? 2,
      sources: ['official-peg'], history: { intraday: false, reference: true }
    });
    changed = true;
  }
  return changed ? [...assets.values()].sort((a, b) => a.code.localeCompare(b.code, 'en')) : current;
}

function dailyQuotes(input: unknown, receivedAt: string): MarketQuote[] {
  if (!Array.isArray(input) || input.length > 1024) throw new Error('Invalid reference matrix');
  const quotes: MarketQuote[] = [];
  const seen = new Set<string>();
  const today = receivedAt.slice(0, 10);
  const cutoff = new Date(Date.parse(today) - 7 * day).toISOString().slice(0, 10);
  for (const row of input) {
    if (!isRecord(row) || typeof row.quote !== 'string') throw new Error('Invalid reference row');
    const assetCode = dailySymbols.get(row.quote);
    if (!assetCode || activePeg(assetCode, receivedAt)) continue;
    if (seen.has(assetCode) || row.base !== 'USD' || !isDate(row.date) || row.date > today
      || typeof row.rate !== 'number' || !Number.isFinite(row.rate) || row.rate <= 0
      || (assetCode === 'USD' && row.rate !== 1)) throw new Error('Invalid reference quote');
    seen.add(assetCode);
    if (assetCode === 'USD' || row.date < cutoff) continue;
    quotes.push({ assetCode, sourceSymbol: row.quote, source: 'frankfurter', usdRate: row.rate,
      cadence: 'daily', timePrecision: 'date', observedOn: row.date, receivedAt });
  }
  if (!seen.has('USD')) throw new Error('Missing reference identity');
  return quotes;
}

function hourlyQuotes(input: unknown, receivedAt: string): MarketQuote[] {
  if (!isRecord(input) || input.base !== 'USD' || !isRecord(input.rates) || input.rates.USD !== 1
    || typeof input.timestamp !== 'number' || !Number.isSafeInteger(input.timestamp)
    || Object.keys(input.rates).length > 1024) throw new Error('Invalid hourly matrix');
  const age = Date.parse(receivedAt) - input.timestamp * 1000;
  if (age < 0 || age > 7 * day) throw new Error('Invalid hourly publication time');
  const observedAt = new Date(input.timestamp * 1000).toISOString();
  const quotes: MarketQuote[] = [];
  for (const [sourceSymbol, usdRate] of Object.entries(input.rates)) {
    const assetCode = hourlySymbols.get(sourceSymbol);
    if (!assetCode || assetCode === 'USD' || activePeg(assetCode, receivedAt)) continue;
    if (typeof usdRate !== 'number' || !Number.isFinite(usdRate) || usdRate <= 0) throw new Error('Invalid hourly quote');
    quotes.push({ assetCode, source: 'oxr', sourceSymbol, usdRate, cadence: 'hourly', timePrecision: 'timestamp', observedAt, receivedAt });
  }
  return quotes;
}

export async function pollMatrices(storage: PollStorage, appId?: string, http: typeof fetch = fetch, clock = Date.now): Promise<MarketQuote[]> {
  async function poll(source: 'oxr' | 'frankfurter') {
    const hourly = source === 'oxr';
    if (hourly && !appId) return [];
    const now = clock();
    const period = hourly ? 3_600_000 : day;
    const slot = Math.floor(now / period);
    const date = new Date(now);
    const month = date.toISOString().slice(0, 7);
    const key = 'matrix:' + source;
    const previous = storage.get<Budget>(key);
    if (previous && now < previous.next) return [];
    const sameMonth = previous?.month === month;
    const retry = previous?.slot === slot;
    const retries = (sameMonth ? previous.retries : 0) + Number(retry);
    const requests = (sameMonth ? previous.requests : 0) + 1;
    // Reserve before network I/O, including failed attempts. Even a 31-day month leaves 128 calls for the account owner.
    if (hourly && (retries > 128 || requests > 872)) return [];
    const budget: Budget = { month, slot, retries, requests, next: (slot + 1) * period };
    storage.put(key, budget);
    const url = hourly ? 'https://openexchangerates.org/api/latest.json' : 'https://api.frankfurter.dev/v2/rates?base=USD';
    let status = 0;
    let retryAfter: string | null = null;
    try {
      const response = await http(url, { headers: hourly ? { Authorization: 'Token ' + appId } : {},
        redirect: 'manual', signal: AbortSignal.timeout(12_000) });
      status = response.status;
      retryAfter = response.headers.get('Retry-After');
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error('Provider unavailable');
      }
      const body = await readMatrix(response);
      const receivedAt = new Date(clock()).toISOString();
      return hourly ? hourlyQuotes(body, receivedAt) : dailyQuotes(body, receivedAt);
    } catch {
      const latest = storage.get<Budget>(key);
      if (latest?.slot !== slot || latest.requests !== requests) return [];
      if (status === 429 || status === 402 || status === 403) {
        const resumed = retryAfter && /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter ?? '');
        const reset = hourly ? Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1) : budget.next;
        budget.next = Math.max(budget.next, Number.isFinite(resumed) ? resumed : reset);
      } else if (!retry && (!status || status === 408 || status >= 500)) {
        budget.next = Math.min(budget.next, now + 15 * 60_000);
      }
      storage.put(key, budget);
      console.warn(JSON.stringify({ event: 'matrix_unavailable', source, status, requests }));
      return [];
    }
  }
  const [hourly, daily] = await Promise.all([poll('oxr'), poll('frankfurter')]);
  return [...hourly, ...daily];
}

async function readMatrix(response: Response): Promise<unknown> {
  const limit = 256 * 1024;
  if (!response.body || Number(response.headers.get('Content-Length')) > limit) {
    await response.body?.cancel();
    throw new Error('Missing or oversized matrix');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let json = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return JSON.parse(json + decoder.decode());
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Oversized matrix');
    }
    json += decoder.decode(value, { stream: true });
  }
}
