import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUsdRate, parseSnapshot, mergeQuotes, type MarketQuote } from '../src/lib/domain/rates.ts';

test('verified instruments normalize only their exact USD leg, including inverse crypto pairs', () => {
  assert.equal(normalizeUsdRate('JPY', 'USD', 'JPY', 150), 150);
  assert.equal(normalizeUsdRate('BTC', 'BTC', 'USD', 80000), 0.0000125);
  assert.equal(normalizeUsdRate('CNY', 'USD', 'CNH', 7), null);
  assert.equal(normalizeUsdRate('EUR', 'GBP', 'EUR', 1.1), null);
  for (const price of [0, -1, Infinity, NaN, Number.MIN_VALUE]) {
    assert.equal(normalizeUsdRate('GBP', 'GBP', 'USD', price), null);
  }
});

const catalog = ['USD', 'GBP'].map(code => ({
  code, name: code, symbol: code, type: 'fiat' as const, precision: 2,
  sources: code === 'USD' ? ['identity' as const] : ['oxr' as const, 'frankfurter' as const, 'finnhub' as const],
  history: { intraday: false, reference: false }
}));
const timestamp = '2026-11-12T09:00:00.000Z';
const pound: MarketQuote = {
  assetCode: 'GBP', usdRate: 0.8, source: 'oxr', cadence: 'hourly', sourceSymbol: 'GBP',
  timePrecision: 'timestamp', observedAt: timestamp, receivedAt: timestamp
};
const usd = { assetCode: 'USD', usdRate: 1, source: 'identity', cadence: 'identity' } as const;
const valid = {
  schemaVersion: 1, revision: 19, dataKind: 'market', generatedAt: timestamp,
  quotes: { USD: usd, GBP: pound }
};

test('the snapshot boundary rejects malformed revisions, wrong identities, future observations and fixture data in production', () => {
  assert.deepEqual(parseSnapshot(valid, catalog), valid);
  for (const patch of [{ schemaVersion: 2 }, { revision: -1 }, { revision: 0.5 }, { generatedAt: 'yesterday' },
                      { dataKind: 'fixture' }, { dataKind: 'demo' }, { quotes: {} }, { quotes: { USD: { ...usd, usdRate: 2 } } }]) {
    assert.equal(parseSnapshot({ ...valid, ...patch }, catalog), null);
  }
  for (const patch of [{ assetCode: 'EUR' }, { source: 'demo' }, { sourceSymbol: '' }, { usdRate: 0 },
                      { usdRate: Infinity }, { usdRate: -0.1 }, { observedAt: '2026-02-31T00:00:00.000Z' },
                      { observedAt: '2027-01-01T00:00:00.000Z' }, { cadence: 'daily' }]) {
    assert.equal(parseSnapshot({ ...valid, quotes: { USD: usd, GBP: { ...pound, ...patch } } }, catalog), null);
  }
  assert.equal(parseSnapshot({ ...valid, quotes: { USD: usd, XX: { ...pound, assetCode: 'XX' } } }, catalog), null);
  const fixture = { ...valid, dataKind: 'fixture' };
  assert.deepEqual(parseSnapshot(fixture, catalog, true), fixture);
});

test('one provider update preserves newer live rates and daily date precision across retries', () => {
  const live: MarketQuote = { ...pound, source: 'finnhub', sourceSymbol: 'OANDA:GBP_USD', cadence: 'streaming' };
  const daily: MarketQuote = { assetCode: 'GBP', usdRate: 0.75, source: 'frankfurter', sourceSymbol: 'GBP',
    timePrecision: 'date', observedOn: '2026-11-12', receivedAt: '2026-11-13T12:00:00.000Z', cadence: 'daily' };
  const original = { USD: usd, GBP: pound };
  const quotes = mergeQuotes(original, [daily, live], catalog);
  assert.equal(quotes?.GBP, live);
  assert.equal(mergeQuotes(quotes!, [pound, daily], catalog), quotes);
  const newer = { ...pound, usdRate: 0.9, observedAt: '2026-11-12T11:00:00.000Z', receivedAt: '2026-11-12T11:01:00.000Z' };
  assert.equal(mergeQuotes(quotes!, [newer], catalog)?.GBP, newer);
  assert.equal(mergeQuotes(original, [newer, { ...pound, usdRate: 0 }], catalog), null);
  assert.equal(original.GBP.usdRate, 0.8);
});
