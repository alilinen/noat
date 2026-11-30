export type MarketSource = 'finnhub' | 'oxr' | 'frankfurter';
export type Source = MarketSource | 'official-peg' | 'identity';

export interface Asset {
  code: string;
  name: string;
  symbol: string;
  type: 'fiat' | 'crypto';
  precision: number;
  sources: Source[];
  history: { intraday: boolean; reference: boolean };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const sources: Source[] = ['identity', 'finnhub', 'oxr', 'frankfurter', 'official-peg'];

export function isAssetCode(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Z][A-Z0-9]*(?:[-.:][A-Z0-9]+)*$/.test(value) && value.length <= 64;
}

function isAsset(value: unknown): value is Asset {
  return isRecord(value) && isAssetCode(value.code)
    && typeof value.name === 'string' && value.name.trim().length > 0 && value.name.length <= 128
    && typeof value.symbol === 'string' && value.symbol.trim().length > 0 && value.symbol.length <= 64
    && (value.type === 'fiat' || value.type === 'crypto')
    && typeof value.precision === 'number' && Number.isInteger(value.precision) && value.precision >= 0 && value.precision <= 20
    && Array.isArray(value.sources) && value.sources.length <= sources.length && new Set(value.sources).size === value.sources.length
    && value.sources.every(source => sources.includes(source))
    && isRecord(value.history) && typeof value.history.intraday === 'boolean' && typeof value.history.reference === 'boolean';
}

export function parseCatalog(input: unknown): Asset[] | null {
  if (!Array.isArray(input) || input.length > 1024 || !input.every(isAsset)) return null;
  return new Set(input.map(asset => asset.code)).size === input.length ? input : null;
}

// First-use presentation metadata is available before the public database responds.
export const pocketAssets: Asset[] = [
  ['GBP', 'British pound', '£'], ['USD', 'US dollar', '$'], ['EUR', 'Euro', '€'],
  ['JPY', 'Japanese yen', '¥'], ['CAD', 'Canadian dollar', 'C$'], ['AUD', 'Australian dollar', 'A$']
].map(([code, name, symbol]) => ({
  code, name, symbol, type: 'fiat', precision: code === 'JPY' ? 0 : 2,
  sources: code === 'USD' ? ['identity'] : ['finnhub', 'oxr', 'frankfurter'],
  history: { intraday: false, reference: false }
}));
