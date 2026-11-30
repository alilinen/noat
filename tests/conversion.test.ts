import test from 'node:test';
import assert from 'node:assert/strict';
import { convert, formatAmount } from '../src/lib/domain/conversion.ts';

const catalog = ['GBP', 'USD', 'EUR', 'JPY', 'CAD', 'BTC'].map((code) => ({
  code, name: code, symbol: code, type: code === 'BTC' ? 'crypto' as const : 'fiat' as const,
  precision: code === 'JPY' ? 0 : code === 'BTC' ? 8 : 2,
  sources: ['oxr' as const, 'finnhub' as const, 'frankfurter' as const],
  history: { intraday: false, reference: false }
}));
const observedAt = '2026-11-10T10:00:00.000Z';
const receivedAt = '2026-11-10T11:05:00.000Z';
function hourly(assetCode: string, usdRate: number) {
  return { assetCode, usdRate, source: 'oxr', sourceSymbol: assetCode, observedAt,
    timePrecision: 'timestamp', receivedAt, cadence: 'hourly' } as const;
}
const snapshot = {
  schemaVersion: 1, revision: 7, generatedAt: receivedAt, dataKind: 'fixture',
  quotes: {
    USD: { assetCode: 'USD', usdRate: 1, source: 'identity', cadence: 'identity' },
    GBP: hourly('GBP', 0.8), EUR: hourly('EUR', 0.92), JPY: hourly('JPY', 150)
  }
} as const;

test('editing either the base or a comparison converts through USD at full precision', () => {
  assert.equal(convert('100', 'GBP', 'USD', catalog, snapshot).value, 125);
  assert.equal(convert('2400', 'JPY', 'GBP', catalog, snapshot).value, 12.8);
  assert.equal(convert('2400', 'JPY', 'EUR', catalog, snapshot).value, 14.72);
});

test('zero is an amount, a known asset converts to itself, incomplete edits and missing rates stay empty', () => {
  assert.equal(convert('0', 'GBP', 'EUR', catalog, snapshot).value, 0);
  assert.equal(convert('.50', 'GBP', 'GBP', catalog, null).value, 0.5);
  assert.equal(convert('10.', 'GBP', 'USD', catalog, snapshot).value, 12.5);
  assert.equal(convert('1', 'BAD', 'BAD', catalog, snapshot).value, null);
  assert.equal(convert('0', 'CAD', 'EUR', catalog, snapshot).value, null);
  for (const raw of ['', '.', '-', '1.2.3', '1e3', 'Infinity', '0x10', '9'.repeat(1025)]) {
    assert.equal(convert(raw, 'GBP', 'USD', catalog, snapshot).value, null, raw);
  }
});

test('a cross reports both sources and ages from the oldest observation, without dating USD', () => {
  const euro = { ...hourly('EUR', 0.92), source: 'frankfurter' as const, cadence: 'daily' as const,
    timePrecision: 'date' as const, observedOn: '2026-11-09', observedAt: undefined };
  const mixed = { ...snapshot, quotes: { ...snapshot.quotes, EUR: euro } };
  const cross = convert('100', 'GBP', 'EUR', catalog, mixed);
  assert.deepEqual(cross.legs.map(q => q.assetCode), ['EUR', 'GBP']);
  assert.equal(cross.legs[0].observedOn, '2026-11-09');
  assert.deepEqual(convert('100', 'USD', 'GBP', catalog, mixed).legs.map(q => q.source), ['oxr']);
});

test('display uses fiat minor units and preserves significant digits for very small crypto', () => {
  const [gbp, , , jpy, , btc] = catalog;
  assert.equal(formatAmount(12.8, gbp), '12.80');
  assert.equal(formatAmount(1234.56, jpy), '1235');
  assert.equal(formatAmount(0, gbp), '0.00');
  assert.equal(formatAmount(null, gbp), '');
  assert.equal(formatAmount(0.0000000000123456789, btc), '0.000000000012345679');
  assert.equal(formatAmount(0.001, gbp), '0.001');
});

test('chosen display decimals round output without changing the underlying value', () => {
  const value = 1.23456;
  assert.equal(formatAmount(value, catalog[0], 2), '1.23');
  assert.equal(formatAmount(value, catalog[0], 3), '1.235');
  assert.equal(formatAmount(value, catalog[0], 4), '1.2346');
  assert.equal(formatAmount(100, catalog[3], 4), '100.0000');
  assert.equal(value, 1.23456);
});
