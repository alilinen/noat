import { activePeg } from '../../domain/pegs.ts';
import { isAssetCode, isRecord } from '../../domain/catalog.ts';
import { isTimestamp, normalizeUsdRate, type MarketQuote } from '../../domain/rates.ts';
import { assetIdentities } from '../../domain/asset-identities.ts';

interface Instrument { assetCode: string; symbol: string; base: string; counter: string; verifiedAt?: string; discoveredAt?: string }
type Instruments = Map<string, Instrument>;
const tradeAgeLimit = 5 * 60_000;

export function verifiedInstruments(config: unknown, now: number): Instruments {
  return parseInstruments(config, now, false);
}

// Discovery permits a subscription; only a validated incoming trade supplies a live quote.
export function subscriptionInstruments(config: unknown, now: number): Instruments {
  return parseInstruments(config, now, true);
}

function parseInstruments(config: unknown, now: number, includeCandidates: boolean): Instruments {
  const symbols: Instruments = new Map();
  if (typeof config === 'string') {
    if (config.length > 64 * 1024) return symbols;
    try { config = JSON.parse(config); } catch { return symbols; }
  }
  if (!isRecord(config) || typeof config.symbolLimit !== 'number' || !Number.isInteger(config.symbolLimit)
    || config.symbolLimit < 1 || config.symbolLimit > 50 || !Array.isArray(config.instruments)
    || !(config.candidates === undefined || Array.isArray(config.candidates))) return symbols;
  const candidates = config.candidates ?? [];
  if (config.instruments.length + candidates.length > config.symbolLimit) return symbols;
  const assetCodes = new Set<string>();
  const seenSymbols = new Set<string>();
  for (const [index, item] of [...config.instruments, ...candidates].entries()) {
    const pending = index >= config.instruments.length;
    if (!isRecord(item) || !isAssetCode(item.assetCode) || !isAssetCode(item.base) || !isAssetCode(item.counter)
      || typeof item.symbol !== 'string' || !/^[A-Z0-9_-]+:[A-Za-z0-9_.:/-]{1,96}$/.test(item.symbol)
      || item.symbol.length > 128 || seenSymbols.has(item.symbol) || assetCodes.has(item.assetCode)
      || item.displaySymbol !== item.base + '/' + item.counter
      || (item.symbol.startsWith('OANDA:') && item.symbol !== 'OANDA:' + item.base + '_' + item.counter)
      || normalizeUsdRate(item.assetCode, item.base, item.counter, 1) === null) return new Map();
    if (pending) {
      if (!item.symbol.startsWith('OANDA:') || assetIdentities.get(item.assetCode)?.type !== 'fiat'
        || !isTimestamp(item.discoveredAt) || Date.parse(item.discoveredAt) > now) return new Map();
      if (includeCandidates) symbols.set(item.symbol, { assetCode: item.assetCode, symbol: item.symbol, base: item.base, counter: item.counter, discoveredAt: item.discoveredAt });
    } else {
      if (typeof item.samplePrice !== 'number' || normalizeUsdRate(item.assetCode, item.base, item.counter, item.samplePrice) === null
        || !isTimestamp(item.observedAt) || !isTimestamp(item.verifiedAt)) return new Map();
      const observed = Date.parse(item.observedAt), verified = Date.parse(item.verifiedAt);
      if (observed > verified || verified - observed > tradeAgeLimit || verified > now) return new Map();
      symbols.set(item.symbol, { assetCode: item.assetCode, symbol: item.symbol, base: item.base, counter: item.counter, verifiedAt: item.verifiedAt });
    }
    seenSymbols.add(item.symbol);
    assetCodes.add(item.assetCode);
  }
  for (const [symbol, instrument] of symbols) {
    if (activePeg(instrument.assetCode, new Date(now).toISOString())) symbols.delete(symbol);
  }
  return symbols;
}

type Frame = { type: 'trade'; quotes: MarketQuote[] } | { type: 'ping' | 'invalid' | 'error' | 'quota' };

export function finnhubFrame(data: unknown, instruments: Instruments, now: number): Frame {
  if (typeof data !== 'string' || data.length > 128 * 1024) return { type: 'invalid' };
  let frame: unknown;
  try { frame = JSON.parse(data); } catch { return { type: 'invalid' }; }
  if (!isRecord(frame)) return { type: 'invalid' };
  if (frame.type === 'ping') return { type: 'ping' };
  if (frame.type === 'error') {
    return { type: typeof frame.msg === 'string' && /quota|limit|permission|access|token/i.test(frame.msg) ? 'quota' : 'error' };
  }
  if (frame.type !== 'trade' || !Array.isArray(frame.data) || frame.data.length > 1024) return { type: 'invalid' };
  const quotes: MarketQuote[] = [];
  const receivedAt = new Date(now).toISOString();
  for (const tick of frame.data) {
    if (!isRecord(tick) || typeof tick.s !== 'string' || typeof tick.p !== 'number'
      || typeof tick.t !== 'number' || !Number.isSafeInteger(tick.t) || tick.t > now || now - tick.t > tradeAgeLimit) continue;
    const instrument = instruments.get(tick.s);
    if (!instrument) continue;
    const { assetCode, base, counter } = instrument;
    const usdRate = normalizeUsdRate(assetCode, base, counter, tick.p);
    if (usdRate === null) continue;
    quotes.push({ assetCode, usdRate, source: 'finnhub', cadence: 'streaming', sourceSymbol: tick.s,
      timePrecision: 'timestamp', observedAt: new Date(tick.t).toISOString(), receivedAt });
  }
  return { type: 'trade', quotes };
}
