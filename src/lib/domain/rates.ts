import { isRecord, type Asset, type MarketSource } from './catalog.ts';
import { activePeg, applyPegQuotes, pegPath, type PegRule } from './pegs.ts';

export type ObservationTime =
  | { timePrecision: 'timestamp'; observedAt: string; observedOn?: never }
  | { timePrecision: 'date'; observedOn: string; observedAt?: never };

export type MarketQuote = ObservationTime & {
  assetCode: string;
  usdRate: number;
  source: MarketSource;
  sourceSymbol: string;
  receivedAt: string;
  cadence: 'streaming' | 'hourly' | 'daily';
};

export type IdentityQuote = {
  assetCode: 'USD'; usdRate: 1; source: 'identity'; cadence: 'identity';
};
export type PegQuote = {
  assetCode: string; usdRate: number; source: 'official-peg'; cadence: 'fixed';
  peg: { anchor: string; rules: PegRule[]; market?: MarketQuote };
};
export type Quote = MarketQuote | IdentityQuote | PegQuote;

export interface Snapshot {
  schemaVersion: 1;
  revision: number;
  generatedAt: string;
  dataKind: 'market' | 'fixture';
  quotes: Record<string, Quote>;
}

export function observationTime(quote: ObservationTime): string {
  return quote.timePrecision === 'date' ? quote.observedOn : quote.observedAt;
}

export function normalizeUsdRate(assetCode: string, base: string, counter: string, price: number): number | null {
  if (!(price > 0) || !Number.isFinite(price) || base === counter) return null;
  if (base === 'USD' && counter === assetCode) return price;
  if (base === assetCode && counter === 'USD' && Number.isFinite(1 / price)) return 1 / price;
  return null;
}

export const USD_IDENTITY: IdentityQuote = { assetCode: 'USD', usdRate: 1, source: 'identity', cadence: 'identity' };
const cadenceFor = { finnhub: 'streaming', oxr: 'hourly', frankfurter: 'daily' } as const;

export function isTimestamp(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  const stamp = Date.parse(value);
  const canonical = value.length === 20 ? value.slice(0, -1) + '.000Z' : value;
  return Number.isFinite(stamp) && new Date(stamp).toISOString() === canonical;
}

export function isDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && isTimestamp(value + 'T00:00:00.000Z');
}

export function isQuote(value: unknown, asset: Asset, at?: string): value is Quote {
  if (!isRecord(value) || value.assetCode !== asset.code) return false;
  if (asset.code === 'USD') return value.usdRate === 1 && value.source === 'identity' && value.cadence === 'identity';
  if (value.source === 'official-peg') {
    if (!at || !asset.sources.includes('official-peg') || value.cadence !== 'fixed' || !isRecord(value.peg)
      || typeof value.usdRate !== 'number' || !(value.usdRate > 0) || !Number.isFinite(value.usdRate)) return false;
    const path = pegPath(asset.code, at);
    return path.rules.length > 0 && value.peg.anchor === path.anchor
      && JSON.stringify(value.peg.rules) === JSON.stringify(path.rules);
  }
  if (typeof value.usdRate !== 'number' || !Number.isFinite(value.usdRate) || value.usdRate <= 0
    || typeof value.source !== 'string' || !Object.hasOwn(cadenceFor, value.source)
    || typeof value.sourceSymbol !== 'string' || !value.sourceSymbol.trim() || value.sourceSymbol.length > 128
    || !isTimestamp(value.receivedAt)) return false;
  const source = value.source as MarketSource;
  if (!asset.sources.includes(source) || value.cadence !== cadenceFor[source]) return false;
  if (source === 'frankfurter') {
    return value.timePrecision === 'date' && isDate(value.observedOn) && value.observedAt === undefined
      && value.observedOn <= value.receivedAt.slice(0, 10);
  }
  return value.timePrecision === 'timestamp' && isTimestamp(value.observedAt) && value.observedOn === undefined
    && Date.parse(value.observedAt) <= Date.parse(value.receivedAt);
}

export function parseSnapshot(input: unknown, catalog: Asset[], allowFixtures = false): Snapshot | null {
  if (!isRecord(input) || input.schemaVersion !== 1 || !Number.isSafeInteger(input.revision)
    || (input.revision as number) < 1 || !isTimestamp(input.generatedAt)
    || !(input.dataKind === 'market' || (allowFixtures && input.dataKind === 'fixture'))
    || !isRecord(input.quotes) || !Object.hasOwn(input.quotes, 'USD')) return null;
  const assets = new Map(catalog.map(asset => [asset.code, asset]));
  const quotes: Record<string, Quote> = {};
  for (const [code, quote] of Object.entries(input.quotes)) {
    const asset = assets.get(code);
    if (!asset || !isQuote(quote, asset, input.generatedAt)) return null;
    quotes[code] = quote;
  }
  const derived = applyPegQuotes(quotes, catalog, input.generatedAt);
  for (const [code, quote] of Object.entries(quotes)) {
    if (quote.source === 'official-peg' && JSON.stringify(derived[code]) !== JSON.stringify(quote)) return null;
  }
  return { schemaVersion: 1, revision: input.revision as number, generatedAt: input.generatedAt, dataKind: input.dataKind, quotes };
}

const priority = { finnhub: 3, oxr: 2, frankfurter: 1 };

export function mergeQuotes(current: Snapshot['quotes'], candidates: readonly unknown[], catalog: Asset[]): Snapshot['quotes'] | null {
  const assets = new Map(catalog.map(asset => [asset.code, asset]));
  let selected = current;
  for (const candidate of candidates) {
    const asset = isRecord(candidate) && typeof candidate.assetCode === 'string' ? assets.get(candidate.assetCode) : undefined;
    if (!asset || !isQuote(candidate, asset)) return null;
    if (candidate.source === 'identity' || candidate.source === 'official-peg') continue;
    if (activePeg(candidate.assetCode, observationTime(candidate))) continue;
    const previous = selected[asset.code];
    if (previous && previous.source !== 'identity' && previous.source !== 'official-peg') {
      const difference = Date.parse(observationTime(candidate)) - Date.parse(observationTime(previous));
      if (difference < 0 || (difference === 0 && priority[candidate.source] <= priority[previous.source])) continue;
    }
    if (selected === current) selected = { ...current };
    selected[asset.code] = candidate;
  }
  return selected;
}
