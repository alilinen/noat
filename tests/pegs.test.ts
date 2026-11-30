import test from 'node:test';
import assert from 'node:assert/strict';
import { activePeg, validatePegRegister, officialPegs, fixedCross, requestPegAnchors } from '../src/lib/domain/pegs.ts';

test('issuer parities retain exact decimals and fixed crosses need no market anchor', () => {
  assert.equal(activePeg('XOF', '2026-11-18')?.unitsPerAnchor, '655.957');
  assert.equal(fixedCross('XOF', 'XAF', '2026-11-18')?.rate, 1);
  assert.equal(fixedCross('BBD', 'BZD', '2026-11-18')?.rate, 1);
  assert.equal(fixedCross('SAR', 'USD', '2026-11-18')?.rate, 0.26666666666666666);
  assert.deepEqual(requestPegAnchors(['XOF', 'XAF', 'EUR', 'SAR'], '2026-11-18'), ['EUR', 'USD']);
  assert.equal(validatePegRegister(officialPegs), true);
});

const sample = officialPegs.find(rule => rule.assetCode === 'XOF')!;
test('register rejects invalid anchors, overlaps, cycles and unverified rate forms; dated gaps resume direct requests', () => {
  for (const patch of [{ anchor: 'XOF' }, { unitsPerAnchor: '0' }, { unitsPerAnchor: '1e3' },
    { effectiveFrom: '2026-02-30' }, { sourceUrl: 'http://example.com' }]) {
    assert.equal(validatePegRegister([{ ...sample, ...patch }]), false);
  }
  assert.equal(validatePegRegister([sample], new Set(['XOF'])), false);
  assert.equal(validatePegRegister([sample, { ...sample, version: 'second' }]), false);
  assert.equal(validatePegRegister([sample, { ...sample, version: 'cycle', assetCode: 'EUR', anchor: 'XOF' }]), false);
  const regimes = [{ ...sample, effectiveTo: '2020-01-01' },
    { ...sample, version: 'repeg', unitsPerAnchor: '100', effectiveFrom: '2021-01-01' }];
  assert.equal(validatePegRegister(regimes), true);
  assert.equal(fixedCross('EUR', 'XOF', '2019-12-31', regimes)?.rate, 655.957);
  assert.equal(fixedCross('EUR', 'XOF', '2020-01-01', regimes), null);
  assert.deepEqual(requestPegAnchors(['XOF'], '2020-06-01', regimes), ['XOF']);
  assert.equal(fixedCross('EUR', 'XOF', '2021-01-01', regimes)?.rate, 100);
});

import { applyPegQuotes } from '../src/lib/domain/pegs.ts';
import { USD_IDENTITY, parseSnapshot, type MarketQuote } from '../src/lib/domain/rates.ts';
import type { Asset } from '../src/lib/domain/catalog.ts';
const at = '2026-11-18T12:00:00.000Z';
const catalog: Asset[] = ['USD', 'EUR', 'XOF', 'XAF', 'SAR'].map(code => ({ code, name: code, symbol: code,
  type: 'fiat', precision: 2, sources: ['identity', 'oxr', 'official-peg'], history: { intraday: false, reference: true } }));
const eur: MarketQuote = { assetCode: 'EUR', source: 'oxr', sourceSymbol: 'EUR', usdRate: 0.8,
  receivedAt: at, observedAt: '2026-11-17T12:00:00.000Z', timePrecision: 'timestamp', cadence: 'hourly' };
test('one publication replaces bulk peg quotes with anchor-derived quotes and retains anchor age', () => {
  const quotes = applyPegQuotes({ USD: USD_IDENTITY, EUR: eur,
    XOF: { ...eur, assetCode: 'XOF', usdRate: 999 } }, catalog, at);
  assert.equal(quotes.XOF.usdRate, 524.7656);
  assert.equal(quotes.SAR.usdRate, 3.75);
  assert.equal(quotes.XOF.source, 'official-peg');
  if (quotes.XOF.source === 'official-peg') assert.deepEqual(quotes.XOF.peg.market, eur);
  const snapshot = { schemaVersion: 1, revision: 1, generatedAt: at, dataKind: 'market', quotes };
  assert.ok(parseSnapshot(snapshot, catalog));
  assert.equal(parseSnapshot({ ...snapshot, quotes: { ...quotes, XOF: { ...quotes.XOF, usdRate: 1 } } }, catalog), null);
  const missing = applyPegQuotes({ ...quotes, EUR: undefined } as never, catalog, at);
  assert.equal(missing.XOF, undefined);
  assert.equal(missing.XAF, undefined);
  const expired = applyPegQuotes(quotes, catalog, at, [{ ...sample, effectiveTo: '2020-01-01' }]);
  assert.equal(expired.XOF, undefined);
});

import { convert } from '../src/lib/domain/conversion.ts';
test('fixed crosses cancel the absent anchor and market crosses inherit only the anchor observation', () => {
  const empty = { schemaVersion: 1 as const, revision: 1, generatedAt: at, dataKind: 'market' as const, quotes: { USD: USD_IDENTITY } };
  const fixed = convert('123.45', 'XOF', 'XAF', catalog, empty);
  assert.equal(fixed.value, 123.45);
  assert.deepEqual(fixed.legs, []);
  assert.equal(fixed.pegRules?.length, 2);
  assert.equal(convert('10', 'XOF', 'USD', catalog, empty).value, null);
  const snapshot = { ...empty, quotes: applyPegQuotes({ USD: USD_IDENTITY, EUR: eur }, catalog, at) };
  const market = convert('655.957', 'XOF', 'USD', catalog, snapshot);
  assert.equal(market.value, 1.25);
  assert.deepEqual(market.legs, [eur]);
  assert.equal(market.pegRules?.[0].authority, 'BCEAO');
});

import { verifiedInstruments } from '../src/lib/server/providers/finnhub.ts';
test('an active official parity consumes no Finnhub subscription', () => {
  const instruments = ['SAR', 'EUR'].map(assetCode => ({ assetCode, symbol: 'OANDA:USD_' + assetCode,
    base: 'USD', counter: assetCode, displaySymbol: 'USD/' + assetCode,
    samplePrice: 1, observedAt: at, verifiedAt: at }));
  assert.deepEqual([...verifiedInstruments({ symbolLimit: 2, instruments }, Date.parse(at)).values()].map(item => item.assetCode), ['EUR']);
});

import { mergeQuotes } from '../src/lib/domain/rates.ts';
import { catalogWithPegs } from '../src/lib/server/providers/matrices.ts';
test('bulk independent peg observations never replace an official path, including with no anchor', () => {
  const selected = mergeQuotes({ USD: USD_IDENTITY }, [{ ...eur, assetCode: 'XOF', usdRate: 999 }], catalog)!;
  assert.equal(selected.XOF, undefined);
  const enriched = catalogWithPegs(catalog.filter(asset => asset.code !== 'XOF'), at);
  assert.ok(enriched.find(asset => asset.code === 'XOF')?.sources.includes('official-peg'));
  const quotes = applyPegQuotes(selected, enriched, at);
  assert.equal(quotes.XOF, undefined);
  assert.equal(quotes.SAR.usdRate, 3.75);
});
