import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { finnhubFrame, verifiedInstruments, subscriptionInstruments } from '../src/lib/server/providers/finnhub.ts';
import { FinnhubConnection, productionFeedEnabled } from '../src/lib/server/providers/finnhub-connection.ts';

const sample = JSON.parse(await readFile(new URL('./fixtures/providers/messages.json', import.meta.url), 'utf8')).synthetic;
const now = Date.parse(sample.asOf);
const instruments = [
  ['EUR', 'OANDA:EUR_USD', 'EUR', 'USD', 1.25], ['JPY', 'OANDA:USD_JPY', 'USD', 'JPY', 150],
  ['CNH', 'OANDA:USD_CNH', 'USD', 'CNH', 7.25], ['BTC', 'COINBASE:BTC-USD', 'BTC', 'USD', 80_000]
].map(([assetCode, symbol, base, counter, samplePrice]) => ({
  assetCode, symbol, base, counter, displaySymbol: base + '/' + counter, samplePrice, observedAt: sample.asOf, verifiedAt: sample.asOf
}));
const config = { symbolLimit: 4, instruments };

test('discovered fiat candidates share the subscription budget without fabricating verification', () => {
  const candidate = { assetCode: 'TRY', symbol: 'OANDA:USD_TRY', base: 'USD', counter: 'TRY', displaySymbol: 'USD/TRY', discoveredAt: sample.asOf };
  const pending = { ...config, symbolLimit: 5, candidates: [candidate] };
  assert.equal(verifiedInstruments(pending, now).size, 4);
  const subscribed = subscriptionInstruments(JSON.stringify(pending), now);
  assert.equal(subscribed.size, 5);
  assert.equal(subscribed.get(candidate.symbol)?.verifiedAt, undefined);
  assert.equal(subscribed.get(candidate.symbol)?.discoveredAt, sample.asOf);
  for (const invalid of [
    { ...pending, symbolLimit: 4 }, { ...pending, candidates: [candidate, candidate] },
    { ...pending, candidates: [{ ...candidate, assetCode: 'CNY' }] },
    { ...pending, candidates: [{ ...candidate, discoveredAt: new Date(now + 1).toISOString() }] },
    { ...pending, candidates: [{ ...candidate, symbol: 'OANDA:USD_CNH', assetCode: 'CNH', counter: 'CNH', displaySymbol: 'USD/CNH' }] },
    { ...pending, candidates: [{ ...candidate, symbol: 'OANDA:USD_XAU', assetCode: 'XAU', counter: 'XAU', displaySymbol: 'USD/XAU' }] }
  ]) assert.equal(subscriptionInstruments(invalid, now).size, 0);
  const quote = finnhubFrame(JSON.stringify({ type: 'trade', data: [{ s: candidate.symbol, p: 35, t: now, v: 0 }] }), subscribed, now);
  assert.equal(quote.type, 'trade');
  if (quote.type === 'trade') assert.equal(quote.quotes[0].source, 'finnhub');
});

test('only a verified USD instrument supplies a recent positive observation for its exact asset and venue', () => {
  const symbols = verifiedInstruments(config, now);
  const result = finnhubFrame(JSON.stringify(sample.finnhub.current), symbols, now);
  assert.equal(result.type, 'trade');
  if (result.type !== 'trade') assert.fail();
  assert.deepEqual(result.quotes.map(q => [q.assetCode, q.usdRate, q.sourceSymbol]), [
    ['EUR', 0.8, 'OANDA:EUR_USD'], ['JPY', 150, 'OANDA:USD_JPY'], ['CNH', 7.25, 'OANDA:USD_CNH'],
    ['BTC', 0.0000125, 'COINBASE:BTC-USD']
  ]);
  assert.equal(result.quotes[0].observedAt, '2026-11-18T12:00:00.000Z');
  for (const bad of [
    { ...config, symbolLimit: 2 }, { ...config, instruments: [instruments[0], instruments[0]] },
    ...[{ assetCode: 'CNY' }, { base: 'USDT' }, { assetCode: 'CNY', counter: 'CNY', displaySymbol: 'USD/CNY' },
      { displaySymbol: 'CNH/USD' }, { samplePrice: 0 }, { symbol: 'USD_CNH' }, { observedAt: 'yesterday' }]
      .map(patch => ({ ...config, instruments: [{ ...instruments[2], ...patch }] }))
  ]) assert.equal(verifiedInstruments(bad, now).size, 0);
  for (const frame of [sample.finnhub.malformed, { type: 'trade', data: [
    { s: 'OANDA:USD_CNH', p: -1, t: now }, { s: 'OANDA:EUR_USD', p: 1.1, t: now + 1 },
    { s: 'OANDA:EUR_USD', p: 1.1, t: now - 3_600_000 }
  ] }]) assert.deepEqual(finnhubFrame(JSON.stringify(frame), symbols, now), { type: 'trade', quotes: [] });
  assert.equal(finnhubFrame(JSON.stringify(sample.finnhub.ping), symbols, now).type, 'ping');
  assert.equal(finnhubFrame(JSON.stringify(sample.finnhub.error), symbols, now).type, 'error');
  assert.equal(finnhubFrame('{', symbols, now).type, 'invalid');
});

test('the production singleton connects with zero viewers, resubscribes after bounded retry, and stops on quota errors', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  t.mock.method(Math, 'random', () => 0.5);
  for (const stage of [undefined, 'development', 'staging']) assert.equal(productionFeedEnabled(stage, 'production-key', true), false);
  assert.equal(productionFeedEnabled('production', 'production-key', false), false);
  assert.equal(productionFeedEnabled('production', 'production-key', true), true);
  const symbols = verifiedInstruments(config, now);
  class Socket extends EventTarget {
    sent: string[] = [];
    accept() {}
    send(frame: string) { this.sent.push(JSON.parse(frame).symbol); }
    close() { this.dispatchEvent(new Event('close')); }
  }
  const store = new Map(), alarms: number[] = [], sockets: Socket[] = [], received: string[] = [];
  let pending: Promise<unknown>[] = [];
  const options = {
    instruments: symbols, storage: { get: (key: string) => store.get(key), put: (key: string, value: unknown) => { store.set(key, value); } },
    wakeBy: async (at: number) => { alarms.push(at); },
    open: async () => { const socket = new Socket(); sockets.push(socket); return { status: 101, webSocket: socket }; },
    commit: async (quotes: {assetCode: string}[]) => { received.push(...quotes.map(q => q.assetCode)); },
    waitUntil: (promise: Promise<unknown>) => { pending.push(promise); }
  };
  const feed = new FinnhubConnection(options);
  await Promise.all([feed.maintain(), feed.maintain()]);
  assert.equal(sockets.length, 1);
  assert.deepEqual(sockets[0].sent, [...symbols.keys()]);
  sockets[0].dispatchEvent(new MessageEvent('message', { data: JSON.stringify(sample.finnhub.current) }));
  await Promise.all(pending);
  assert.deepEqual(received, ['EUR', 'JPY', 'CNH', 'BTC']);
  t.mock.timers.setTime(now + 91_000);
  await feed.maintain();
  const due = alarms.at(-1)!;
  assert.ok(due >= Date.now() + 5000 && due <= Date.now() + 10_000);
  const restarted = new FinnhubConnection(options);
  await restarted.maintain();
  assert.equal(sockets.length, 1);
  t.mock.timers.setTime(due);
  await restarted.maintain();
  assert.deepEqual(sockets[1].sent, sockets[0].sent);
  pending = [];
  sockets[1].dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'error', msg: 'Quota exceeded' }) }));
  await Promise.all(pending);
  t.mock.timers.setTime(due + 3_600_000);
  await new FinnhubConnection(options).maintain();
  assert.equal(sockets.length, 2);
});

test('failed upgrades obey persisted exponential backoff and jitter even after repeated maintenance calls', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  t.mock.method(Math, 'random', () => 0.5);
  const store = new Map();
  let attempts = 0, wake = 0;
  const feed = new FinnhubConnection({
    instruments: verifiedInstruments(config, now),
    storage: { get: key => store.get(key), put: (key, value) => { store.set(key, value); } },
    wakeBy: async at => { wake = at; },
    open: async () => { attempts++; return { status: 503, webSocket: null }; },
    commit: async () => {}, waitUntil: () => {}
  });
  for (const delay of [7500, 15000, 30000, 60000, 120000, 225000, 225000]) {
    const before = attempts;
    await feed.maintain();
    assert.equal(wake - Date.now(), delay);
    await feed.maintain();
    assert.equal(attempts, before + 1);
    t.mock.timers.setTime(wake);
  }
});

test('a dated eligibility change replaces subscriptions on the same upstream connection', async () => {
  class Socket extends EventTarget {
    sent: unknown[] = [];
    accept() {}
    send(frame: string) { this.sent.push(JSON.parse(frame)); }
    close() {}
  }
  const socket = new Socket();
  let connections = 0;
  const symbols = verifiedInstruments(config, now);
  const feed = new FinnhubConnection({ instruments: new Map([...symbols].slice(0, 1)),
    storage: { get: () => undefined, put: () => {} }, wakeBy: async () => {}, waitUntil: () => {}, commit: async () => {},
    open: async () => { connections++; return { status: 101, webSocket: socket }; } });
  await feed.maintain();
  socket.sent = [];
  feed.setInstruments(new Map([...symbols].slice(1, 2)));
  assert.equal(connections, 1);
  assert.deepEqual(socket.sent, [{ type: 'unsubscribe', symbol: 'OANDA:EUR_USD' }, { type: 'subscribe', symbol: 'OANDA:USD_JPY' }]);
});

test('a local feed requires an explicitly dedicated key and valid JSON instrument configuration', () => {
  assert.equal(productionFeedEnabled('local', 'dedicated-key', true), false);
  assert.equal(productionFeedEnabled('local', 'dedicated-key', true, true), true);
  assert.equal(productionFeedEnabled('local', 'dedicated-key', false, true), false);
  assert.equal(productionFeedEnabled('staging', 'key', true, true), false);
  assert.equal(productionFeedEnabled('local', '', true, true), false);
  assert.deepEqual(verifiedInstruments(JSON.stringify(config), now), verifiedInstruments(config, now));
  assert.equal(verifiedInstruments('{', now).size, 0);
  assert.equal(verifiedInstruments(' '.repeat(65537), now).size, 0);
});
