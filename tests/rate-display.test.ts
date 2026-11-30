import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactAge, conversionCadence, delayedRate, usdDatasetObservation } from '../src/lib/domain/rate-display.ts';
import { convert } from '../src/lib/domain/conversion.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from './fixtures/pocket.ts';
import type { MarketQuote } from '../src/lib/domain/rates.ts';

const now = Date.parse('2026-11-24T12:00:00Z');
const live: MarketQuote = { assetCode: 'GBP', usdRate: .8, source: 'finnhub', sourceSymbol: 'OANDA:GBP_USD', cadence: 'streaming',
  timePrecision: 'timestamp', observedAt: new Date(now).toISOString(), receivedAt: new Date(now).toISOString() };
test('row cadence follows the base pair, including USD, mixed feeds and fixed conversions', () => {
  const snapshot = { ...fixtureSnapshot, quotes: { USD: fixtureSnapshot.quotes.USD, GBP: live,
    EUR: { ...live, assetCode: 'EUR', source: 'oxr', cadence: 'hourly' } as MarketQuote,
    JPY: { ...live, assetCode: 'JPY', source: 'frankfurter', cadence: 'daily', timePrecision: 'date', observedAt: undefined, observedOn: '2026-11-24' } as MarketQuote } };
  const cadence = (base: string, target: string) => conversionCadence(convert('1', base, target, pocketAssets, snapshot), pocketAssets, now)?.label;
  assert.equal(cadence('GBP', 'USD'), 'Live');
  assert.equal(cadence('GBP', 'EUR'), 'Hourly');
  assert.equal(cadence('GBP', 'JPY'), 'Daily');
  assert.equal(cadence('EUR', 'USD'), 'Hourly');
  assert.equal(cadence('JPY', 'USD'), 'Daily');
  assert.equal(cadence('GBP', 'CAD'), undefined);
  const catalog = [...pocketAssets, { ...pocketAssets[0], code: 'GIP' }];
  assert.equal(conversionCadence(convert('1', 'GBP', 'GIP', catalog, null), catalog, now, 'offline')?.label, 'Fixed');
});
test('offline, failed, delayed and closed feeds never claim to be live', () => {
  const result = { value: 1.25, legs: [live] };
  assert.equal(conversionCadence(result, pocketAssets, now, 'offline')?.label, 'Saved');
  assert.equal(conversionCadence(result, pocketAssets, now, 'unavailable')?.label, 'Saved');
  assert.equal(conversionCadence(result, pocketAssets, now + 10 * 60_000)?.label, 'Delayed');
  const friday = { ...live, observedAt: '2026-11-27T21:58:00Z' };
  assert.equal(conversionCadence({ ...result, legs: [friday] }, pocketAssets, Date.parse('2026-11-28T12:00:00Z'))?.label, 'Closed');
});
test('compact age distinguishes minutes from months and preserves date-only precision', () => {
  for (const [days, label] of [[1,'1d'],[3,'3d'],[7,'1w'],[14,'2w'],[30,'1m'],[60,'2m']] as const) {
    assert.equal(compactAge({timePrecision:'timestamp',observedAt:new Date(now-days*86400000).toISOString()},now),label);
  }
  assert.equal(compactAge({timePrecision:'timestamp',observedAt:'2026-11-24T11:58:00Z'},now),'2min');
  assert.equal(compactAge({timePrecision:'date',observedOn:'2026-11-24'},now),'Today');
});
test('daily and hourly data only warn after their grace periods', () => {
  const quote = fixtureSnapshot.quotes.EUR as Extract<MarketQuote, { timePrecision: 'timestamp' }>;
  assert.equal(delayedRate({...quote,observedAt:'2026-11-24T11:00:00Z'},now,pocketAssets),false);
  assert.equal(delayedRate({...quote,observedAt:'2026-11-24T09:00:00Z'},now,pocketAssets),true);
  const daily: MarketQuote = {...quote,source:'frankfurter',cadence:'daily',timePrecision:'date',observedAt:undefined,observedOn:'2026-11-23'};
  assert.equal(delayedRate(daily,now,pocketAssets),false);
  assert.equal(delayedRate({...daily,observedOn:'2026-11-20'},now,pocketAssets),true);
});

test('weekend closure preserves valid closing rates without hiding prior outages or crypto delays', () => {
  const sunday = Date.parse('2026-11-29T12:00:00Z');
  const friday = { ...live, observedAt: '2026-11-27T21:58:00Z' } as MarketQuote;
  const hourly = { ...friday, source: 'oxr', cadence: 'hourly', observedAt: '2026-11-27T21:00:00Z' } as MarketQuote;
  assert.equal(delayedRate(friday, sunday, pocketAssets), false);
  assert.equal(delayedRate(hourly, sunday, pocketAssets), false);
  assert.equal(delayedRate({ ...friday, observedAt: '2026-11-26T21:58:00Z' } as MarketQuote, sunday, pocketAssets), true);
  assert.equal(delayedRate({ ...hourly, observedAt: '2026-11-27T18:00:00Z' } as MarketQuote, sunday, pocketAssets), true);
  assert.equal(delayedRate(friday, Date.parse('2026-11-29T22:06:00Z'), pocketAssets), true);
  const crypto = { ...pocketAssets[0], code: 'BTC', type: 'crypto' as const };
  assert.equal(delayedRate({ ...hourly, assetCode: 'BTC' }, sunday, [...pocketAssets, crypto]), true);
  // The same local close is 21:59 UTC in winter and 20:59 UTC in summer.
  assert.equal(delayedRate({ ...hourly, observedAt: '2026-07-10T20:00:00Z' } as MarketQuote,
    Date.parse('2026-07-12T12:00:00Z'), pocketAssets), false);
  assert.equal(delayedRate({ ...friday, observedAt: '2026-10-30T20:58:00Z' } as MarketQuote,
    Date.parse('2026-11-01T12:00:00Z'), pocketAssets), false);
});


test('USD freshness follows actual FX observations without changing its arithmetic identity', () => {
  const identity = structuredClone(fixtureSnapshot.quotes.USD);
  const quote = usdDatasetObservation(fixtureSnapshot, pocketAssets)!;
  assert.equal(compactAge(quote, now), '2w');
  assert.equal(delayedRate(quote, now, pocketAssets), true);
  const downloadedAgain = {...fixtureSnapshot, generatedAt: new Date(now).toISOString(),
    quotes: Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code,q]) => [code, {...q, receivedAt: new Date(now).toISOString()}]))};
  assert.equal(compactAge(usdDatasetObservation(downloadedAgain, pocketAssets)!, now), '2w');
  assert.deepEqual(fixtureSnapshot.quotes.USD, identity);
});

test('a fresh FX observation refreshes USD but crypto ticks and derived pegs do not', () => {
  const eur = fixtureSnapshot.quotes.EUR as MarketQuote;
  const fresh: MarketQuote = {...eur, timePrecision:'timestamp', observedOn:undefined, observedAt: new Date(now).toISOString()};
  const catalog = [...pocketAssets, {...pocketAssets[0], code:'BTC', type:'crypto' as const}];
  const withCrypto = {...fixtureSnapshot, quotes:{...fixtureSnapshot.quotes, BTC:{...fresh,assetCode:'BTC'}}};
  assert.equal(compactAge(usdDatasetObservation(withCrypto,catalog)!,now),'2w');
  const updated = {...withCrypto, quotes:{...withCrypto.quotes, EUR:fresh}};
  assert.equal(usdDatasetObservation(updated,catalog),fresh);
  assert.equal(delayedRate(usdDatasetObservation(updated,catalog)!,now,catalog),false);
  const daily: MarketQuote = {...eur,source:'frankfurter',cadence:'daily',timePrecision:'date',observedAt:undefined,observedOn:'2026-11-18'};
  assert.equal(compactAge(usdDatasetObservation({...fixtureSnapshot,quotes:{USD:fixtureSnapshot.quotes.USD,EUR:daily}},catalog)!,now),'6d');
  const derivedOnly = {...fixtureSnapshot, quotes:{USD:fixtureSnapshot.quotes.USD,
    GIP:{assetCode:'GIP',usdRate:0.8,source:'official-peg' as const,cadence:'fixed' as const,peg:{anchor:'GBP',rules:[],market:fresh}}}};
  assert.equal(usdDatasetObservation(derivedOnly,[...catalog,{...pocketAssets[0],code:'GIP',type:'fiat'}]),undefined);
  assert.equal(usdDatasetObservation(null,catalog),undefined);
  assert.equal(usdDatasetObservation({...fixtureSnapshot,quotes:{USD:fixtureSnapshot.quotes.USD}},catalog),undefined);
});
