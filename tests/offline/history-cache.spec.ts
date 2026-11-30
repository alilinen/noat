import { test, expect } from '../fixtures/existing-device.ts';
import { build } from 'vite';
import { resolve } from 'node:path';

let source = '';
test.beforeAll(async () => {
  const result = await build({ configFile: false, logLevel: 'silent', build: {
    write: false, minify: false, lib: { entry: resolve('tests/fixtures/cache-probe.ts'), formats: ['es'], fileName: 'cache-probe' }
  } });
  const output = Array.isArray(result) ? result[0] : result;
  if (!('output' in output)) throw new Error('Expected cache probe build');
  const chunk = output.output.find(file => file.type === 'chunk');
  if (!chunk || chunk.type !== 'chunk') throw new Error('Expected cache probe JavaScript');
  source = chunk.code;
});

test.beforeEach(async ({ context }) => {
  await context.route('**/cache-host', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Cache probe</title>' }));
  await context.route('**/cache-probe.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
});

test('saved history migrates atomically, survives reload, and retains concurrent newer writes', async ({ page, context }) => {
  await page.goto('/cache-host');
  const migrated = await page.evaluate(async () => {
    const open = indexedDB.open('keyval-store');
    open.onupgradeneeded = () => open.result.createObjectStore('keyval');
    await new Promise<void>(resolve => open.onsuccess = () => resolve());
    const tx = open.result.transaction('keyval', 'readwrite');
    tx.objectStore('keyval').put({ schemaVersion: 1, entries: {
      '/api/rates/history?base=GBP&target=EUR': { data: [1.2, 1.3], fetchedAt: 1000 },
      '/api/rates/history?base=GBP&target=JPY': { data: [180, 181], fetchedAt: 1000 }
    } }, 'noat-public-history-v1');
    await new Promise<void>(resolve => tx.oncomplete = () => resolve()); open.result.close();
    const url = '/cache-probe.js', api = await import(url);
    const parse = (data: unknown) => Array.isArray(data) && data.every(Number.isFinite) ? data : null;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new DOMException('Storage full', 'QuotaExceededError'); };
    let failed = false;
    try { await api.readHistoryCache('/api/rates/history?base=GBP&target=EUR', parse, 1000, 2000); }
    catch { failed = true; }
    finally { IDBObjectStore.prototype.put = put; }
    return { failed, saved: await api.readHistoryCache('/api/rates/history?base=GBP&target=EUR', parse, 1000, 2000) };
  });
  expect(migrated).toEqual({ failed: true, saved: { data: [1.2, 1.3], fetchedAt: 1000, stale: false } });
  const other = await context.newPage(); await other.goto('/cache-host');
  await Promise.all([page.evaluate(async () => {
    const url = '/cache-probe.js', api = await import(url);
    await api.saveHistoryCache('/api/rates/history?base=GBP&target=EUR', [1.4], (x: unknown) => Array.isArray(x) ? x : null, 3000);
  }), other.evaluate(async () => {
    const url = '/cache-probe.js', api = await import(url);
    await api.saveHistoryCache('/api/rates/history?base=GBP&target=EUR', [1.1], (x: unknown) => Array.isArray(x) ? x : null, 2000);
    await api.saveHistoryCache('/api/rates/history?base=GBP&target=USD', [1.5], (x: unknown) => Array.isArray(x) ? x : null, 4000);
  })]);
  await page.reload();
  const result = await page.evaluate(async () => {
    const url = '/cache-probe.js', api = await import(url);
    return Promise.all(['EUR', 'JPY', 'USD'].map(target => api.readHistoryCache('/api/rates/history?base=GBP&target=' + target,
      (x: unknown) => Array.isArray(x) ? x : null, 1000, 5000)));
  });
  expect(result).toEqual([{ data: [1.4], fetchedAt: 3000, stale: true }, { data: [180, 181], fetchedAt: 1000, stale: true }, { data: [1.5], fetchedAt: 4000, stale: false }]);
});

test('a future cache version is preserved when an older app attempts to read or save', async ({ page }) => {
  await page.goto('/cache-host');
  expect(await page.evaluate(async () => {
    const open = indexedDB.open('keyval-store'); open.onupgradeneeded = () => open.result.createObjectStore('keyval');
    await new Promise<void>(resolve => open.onsuccess = () => resolve());
    let tx = open.result.transaction('keyval', 'readwrite');
    tx.objectStore('keyval').put({ schemaVersion: 9, future: 'keep' }, 'noat-public-history-v1');
    await new Promise<void>(resolve => tx.oncomplete = () => resolve());
    const url = '/cache-probe.js', api = await import(url);
    let rejected = false;
    try { await api.saveHistoryCache('/api/rates/history?base=GBP', [1], (x: unknown) => x, 1000); } catch { rejected = true; }
    tx = open.result.transaction('keyval'); const read = tx.objectStore('keyval').get('noat-public-history-v1');
    await new Promise<void>(resolve => read.onsuccess = () => resolve()); open.result.close();
    return { rejected, saved: read.result };
  })).toEqual({ rejected: true, saved: { schemaVersion: 9, future: 'keep' } });
});

test('legacy index histories migrate and a later-arriving older publication cannot replace them', async ({ page }) => {
  await page.goto('/cache-host');
  const result = await page.evaluate(async () => {
    const envelope = { schemaVersion: 1, source: 'ECB', base: '1999 Q1 = 100', fetchedAt: '2026-11-27T12:00:00Z', latestDate: '2026-11-26', period: '1M' };
    const history = { ...envelope, series: [{ code: 'GBP', points: [['2026-11-26', 102]] }] };
    const open = indexedDB.open('keyval-store'); open.onupgradeneeded = () => open.result.createObjectStore('keyval');
    await new Promise<void>(resolve => open.onsuccess = () => resolve());
    const tx = open.result.transaction('keyval', 'readwrite');
    tx.objectStore('keyval').put({ schemaVersion: 1, entries: { 'history:1M:GBP': { savedAt: 1000, data: history } } }, 'noat-public-indices-v1');
    await new Promise<void>(resolve => tx.oncomplete = () => resolve()); open.result.close();
    const url = '/cache-probe.js', api = await import(url);
    const before = await api.readIndexHistories('1M', ['GBP', 'EUR']);
    await api.saveIndexHistory({ ...history, fetchedAt: '2026-11-26T12:00:00Z', series: [{ code: 'GBP', points: [['2026-11-26', 99]] }] });
    await api.saveIndexHistory({ ...history, series: [{ code: 'EUR', points: [['2026-11-26', 101]] }] });
    const after = await api.readIndexHistories('1M', ['GBP', 'EUR']);
    return { before: before.map((x: any) => x.series[0].points[0][1]), after: after.map((x: any) => x.series[0].points[0][1]) };
  });
  expect(result).toEqual({ before: [102], after: [102, 101] });
});

test('history cache survives reload with query identity, validation, TTL, newest writes, and bounded eviction', async ({ page }) => {
  await page.route('**/cache-probe.js', route => route.fulfill({ contentType: 'text/javascript', body: source }));
  await page.route('**/api/**', route => route.fulfill({ status: 503 }));
  await page.goto('/');
  const saved = await page.evaluate(async () => {
    const moduleUrl = '/cache-probe.js';
    const api = await import(moduleUrl);
    const parse = (value: unknown) => Array.isArray(value) && value.every(Number.isFinite) ? value : null;
    const key = '/api/rates/intraday?target=EUR&base=GBP&range=48H';
    await api.saveHistoryCache(key, [1, 2], parse, 1000);
    await api.saveHistoryCache(key, [9], parse, 900);
    try { await api.saveHistoryCache(key, ['bad'], parse); return false; } catch { return true; }
  });
  expect(saved).toBe(true);
  await page.reload();
  const result = await page.evaluate(async () => {
    const moduleUrl = '/cache-probe.js';
    const api = await import(moduleUrl);
    const parse = (value: unknown) => Array.isArray(value) && value.every(Number.isFinite) ? value : null;
    const key = '/api/rates/intraday?range=48H&base=GBP&target=EUR';
    const fresh = await api.readHistoryCache(key, parse, 1000, 2000);
    const stale = await api.readHistoryCache(key, parse, 1000, 2001);
    const missing = await api.readHistoryCache('/api/rates/intraday?base=USD', parse, 1000, 2000);
    for (let i = 0; i < 24; i++) await api.saveHistoryCache('/api/rates/intraday?base=GBP&target=A' + i, [i], parse, 3000 + i);
    const evicted = await api.readHistoryCache(key, parse, 1000, 5000);
    return { fresh, stale, missing, evicted };
  });
  expect(result).toEqual({ fresh: { data: [1, 2], fetchedAt: 1000, stale: false }, stale: { data: [1, 2], fetchedAt: 1000, stale: true }, missing: null, evicted: null });
});
