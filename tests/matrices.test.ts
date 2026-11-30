import test from 'node:test';
import assert from 'node:assert/strict';
import daily from './fixtures/providers/rates.json' with { type: 'json' };
import messages from './fixtures/providers/messages.json' with { type: 'json' };
import { mergeQuotes, USD_IDENTITY } from '../src/lib/domain/rates.ts';
import { observedCatalog, pollMatrices } from '../src/lib/server/providers/matrices.ts';

function localStorage() {
  const data = new Map<string, unknown>();
  return { get: <T>(key: string) => data.get(key) as T | undefined, put: (key: string, value: unknown) => data.set(key, structuredClone(value)) };
}

test('a fresh keyless daily matrix opens only priced, reviewed fiat and crypto and preserves its source dates', async () => {
  const received = '2026-11-18T12:30:00.000Z';
  const calls: string[] = [];
  const http: typeof fetch = async (url) => {
    calls.push(String(url));
    return Response.json([...daily, { base: 'USD', quote: 'CNH', date: '2026-11-18', rate: 7 }]);
  };
  const quotes = await pollMatrices(localStorage(), undefined, http, () => Date.parse(received));
  assert.deepEqual(calls, ['https://api.frankfurter.dev/v2/rates?base=USD']);
  assert.deepEqual(quotes.find(q => q.assetCode === 'BTC'), {
    assetCode: 'BTC', source: 'frankfurter', sourceSymbol: 'BTC', usdRate: 0.00001547,
    cadence: 'daily', timePrecision: 'date', observedOn: '2026-11-17', receivedAt: received
  });
  const catalog = observedCatalog([], quotes, ['JPY']);
  assert.deepEqual(catalog.map(a => a.code), ['BTC', 'JPY', 'USD']);
  assert.equal(catalog[0].type, 'crypto');
  assert.deepEqual(catalog[0].sources, ['frankfurter']);
  assert.equal(catalog[1].precision, 0);
  assert.ok(catalog[1].sources.includes('finnhub'));
  assert.equal(catalog[1].history.intraday, true);
  const staleCapability = catalog.map(asset => ({ ...asset, history: { ...asset.history, intraday: false } }));
  assert.equal(observedCatalog(staleCapability, quotes, ['JPY'])[1].history.intraday, true);
  assert.equal(catalog[0].history.intraday, false);
  assert.deepEqual(catalog[2].sources, ['identity']);
});

test('weekend checkpoints share one hourly USD matrix and one daily fallback across duplicate deliveries', async () => {
  let now = Date.parse('2026-11-21T12:30:00Z');
  const store = localStorage();
  const paths: string[] = [];
  const http: typeof fetch = async (url, init) => {
    const path = new URL(String(url));
    paths.push(path.pathname);
    if (path.pathname.endsWith('latest.json')) {
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Token test-key');
      assert.equal(init?.redirect, 'manual');
      assert.equal(path.search, '');
      return Response.json({ ...messages.synthetic.openExchangeRates.current, timestamp: Math.floor(now / 1000) - 600 });
    }
    return Response.json(daily);
  };
  const poll = () => pollMatrices(store, 'test-key', http, () => now);
  const all = (await Promise.all([poll(), poll(), poll()])).flat();
  const catalog = observedCatalog([], all, []);
  const selected = mergeQuotes({ USD: USD_IDENTITY }, all, catalog);
  assert.deepEqual(paths.sort(), ['/api/latest.json', '/v2/rates']);
  assert.deepEqual(selected?.CNY, { assetCode: 'CNY', sourceSymbol: 'CNY', source: 'oxr',
    usdRate: 7.2, cadence: 'hourly', timePrecision: 'timestamp', observedAt: '2026-11-21T12:20:00.000Z',
    receivedAt: '2026-11-21T12:30:00.000Z' });
  assert.equal(selected?.JPY.source, 'frankfurter');
  assert.equal(selected?.CNH, undefined);
  assert.deepEqual(selected?.USD, USD_IDENTITY);
  now += 60 * 60_000;
  assert.ok((await poll()).length);
  assert.deepEqual(paths, ['/api/latest.json', '/v2/rates', '/api/latest.json']);
});

test('daily reference polling survives restarts, skips repeat checkpoints and resumes the next UTC day', async () => {
  const store = localStorage();
  let now = Date.parse('2026-11-18T21:00:00Z'), requests = 0;
  const http: typeof fetch = async () => { requests++; return Response.json(daily); };
  const first = await pollMatrices(store, undefined, http, () => now);
  assert.ok(first.length);
  now += 15 * 60_000;
  assert.deepEqual(await pollMatrices(store, undefined, http, () => now), []);
  // A fresh invocation uses the same durable budget; no in-memory scheduler state is needed.
  assert.equal(requests, 1);
  now = Date.parse('2026-11-19T00:00:00Z');
  assert.ok((await pollMatrices(store, undefined, http, () => now)).length);
  assert.equal(requests, 2);
});

test('transient outages allow one delayed retry per hour and keep every scheduled hour inside the monthly allowance', async t => {
  t.mock.method(console, 'warn', () => {});
  const store = localStorage();
  const start = Date.parse('2026-10-01T00:00:00Z');
  let now = start;
  const requests = new Map<number, number>();
  const http: typeof fetch = async url => {
    if (!String(url).includes('openexchangerates')) return Response.json(daily);
    const hour = Math.floor((now - start) / 3_600_000);
    requests.set(hour, (requests.get(hour) ?? 0) + 1);
    return new Response(null, { status: 503 });
  };
  const poll = () => pollMatrices(store, 'test-key', http, () => now);
  for (let quarter = 0; quarter < 31 * 24 * 4; quarter++) {
    now = start + quarter * 15 * 60_000;
    await poll();
  }
  assert.equal(requests.size, 744);
  assert.equal(requests.get(0), 2);
  assert.equal(requests.get(743), 1);
  assert.equal([...requests.values()].reduce((n, count) => n + count, 0), 872);
  now = Date.parse('2026-11-01T00:00:00Z');
  await poll();
  now += 15 * 60_000;
  await poll();
  assert.equal(requests.get(744), 2);
});

test('quota responses pause through Retry-After or the next UTC month while reference rates keep working', async t => {
  t.mock.method(console, 'warn', () => {});
  for (const retryAfter of [undefined, '7200', 'Wed, 18 Nov 2026 14:00:00 GMT']) {
    const store = localStorage();
    let now = Date.parse('2026-11-18T12:00:00Z');
    let hourlyCalls = 0;
    const http: typeof fetch = async url => {
      if (!String(url).includes('openexchangerates')) return Response.json(daily);
      hourlyCalls++;
      return new Response(null, { status: 429, headers: retryAfter ? { 'Retry-After': retryAfter } : {} });
    };
    const poll = () => pollMatrices(store, 'test-key', http, () => now);
    assert.equal((await poll())[0].source, 'frankfurter');
    now += 3_600_000;
    await poll();
    assert.equal(hourlyCalls, 1);
    now = Date.parse(retryAfter ? '2026-11-18T14:00:00Z' : '2026-12-01T00:00:00Z');
    await poll();
    assert.equal(hourlyCalls, 2);
  }
});

test('invalid provider responses leave the last accepted quotes intact and a later download of the same date stays unchanged', async t => {
  t.mock.method(console, 'warn', () => {});
  let now = Date.parse('2026-11-18T12:30:00Z');
  const store = localStorage();
  let hourly: unknown = messages.synthetic.openExchangeRates.current;
  let reference: unknown = daily;
  const http: typeof fetch = async url => Response.json(String(url).includes('openexchangerates') ? hourly : reference);
  const poll = () => pollMatrices(store, 'test-key', http, () => now);
  const first = await poll();
  const catalog = observedCatalog([], first, []);
  const initial = mergeQuotes({ USD: USD_IDENTITY }, first, catalog)!;
  hourly = messages.synthetic.openExchangeRates.older;
  now += 3_600_000;
  assert.equal(mergeQuotes(initial, await poll(), catalog), initial);
  for (const invalid of [
    messages.synthetic.openExchangeRates.malformed,
    { ...messages.synthetic.openExchangeRates.current, rates: { USD: 1, BTC: 0, EUR: 9 } },
    { ...messages.synthetic.openExchangeRates.current, base: 'EUR' },
    { ...messages.synthetic.openExchangeRates.current, rates: { USD: 9, EUR: 9 } },
    { ...messages.synthetic.openExchangeRates.current, timestamp: 9_000_000_000 },
    { ...messages.synthetic.openExchangeRates.current, timestamp: 1 }
  ]) {
    now += 3_600_000;
    hourly = invalid;
    assert.deepEqual(await poll(), []);
  }
  now += 86_400_000;
  const replay = await poll();
  assert.ok(replay.length);
  assert.equal(mergeQuotes(initial, replay, catalog), initial);
  now += 86_400_000;
  reference = [...daily, { ...daily[0], rate: 0 }];
  assert.deepEqual(await poll(), []);
});
