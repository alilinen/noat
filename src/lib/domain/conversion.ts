import { applyPegQuotes, fixedCross, type PegRule } from './pegs.ts';
import type { Asset } from './catalog.ts';
import { observationTime, type MarketQuote, type Snapshot } from './rates.ts';

// A 512-character calculation can emit extra leading zeros plus 16 significant digits.
export function parseAmount(raw: string): number | null {
  const text = raw.trim();
  if (text.length > 1024 || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const amount = Number(text);
  return Number.isFinite(amount) ? amount : null;
}

export interface Conversion {
  value: number | null;
  /** Contributing market observations, oldest first. */
  legs: MarketQuote[];
  pegRules?: PegRule[];
}

export function convert(raw: string, from: string, to: string, catalog: Asset[], snapshot: Snapshot | null, at = new Date().toISOString()): Conversion {
  const amount = parseAmount(raw);
  if (amount === null || !catalog.some(asset => asset.code === from) || !catalog.some(asset => asset.code === to)) {
    return { value: null, legs: [] };
  }
  if (from === to) return { value: amount, legs: [] };
  const fixed = fixedCross(from, to, at);
  if (fixed) {
    const value = amount * fixed.rate;
    return { value: Number.isFinite(value) ? value : null, legs: [], pegRules: fixed.rules };
  }
  const quotes = snapshot ? applyPegQuotes(snapshot.quotes, catalog, at) : {};
  const source = quotes[from];
  const target = quotes[to];
  if (!source || !target || !(source.usdRate > 0) || !(target.usdRate > 0)
      || !Number.isFinite(source.usdRate) || !Number.isFinite(target.usdRate)) {
    return { value: null, legs: [] };
  }
  const value = amount / source.usdRate * target.usdRate;
  const legs = [...new Map([source, target].flatMap(quote => quote.source === 'identity' ? []
    : quote.source === 'official-peg' ? (quote.peg.market ? [quote.peg.market] : []) : [quote])
    .map(quote => [quote.assetCode, quote])).values()]
    .sort((a, b) => Date.parse(observationTime(a)) - Date.parse(observationTime(b)));
  const pegRules = [source, target].flatMap(quote => quote.source === 'official-peg' ? quote.peg.rules : []);
  return { value: Number.isFinite(value) ? value : null, legs, ...(pegRules.length ? { pegRules } : {}) };
}

export function formatAmount(value: number | null, asset: Asset, decimals?: number): string {
  if (value === null || !Number.isFinite(value)) return '';
  if (decimals !== undefined) return value.toLocaleString('en-GB', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false });
  const tiny = value !== 0 && Math.abs(value) < 10 ** -asset.precision;
  const options = asset.type === 'crypto' || tiny
    ? { maximumSignificantDigits: asset.type === 'crypto' ? Math.max(4, asset.precision) : 3 }
    : { minimumFractionDigits: asset.precision, maximumFractionDigits: asset.precision };
  return value.toLocaleString('en-GB', { ...options, useGrouping: false });
}
