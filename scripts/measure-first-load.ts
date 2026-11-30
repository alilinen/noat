// Reproducible local production-build measurement. Never use a development server.
// Usage: CHROME_EXECUTABLE=... node scripts/measure-first-load.ts ORIGIN LABEL OUTPUT [RUNS]
// COMPARISON_ORIGIN=... alternates the frozen baseline and candidate for each sample.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from '@playwright/test';

const [origin = 'http://127.0.0.1:4207', label = 'baseline', output = '/tmp/noat-first-load.json', count = '5'] = process.argv.slice(2);
assert(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Only measure an isolated local production server');
const targets = [{ origin, label }];
if (process.env.COMPARISON_ORIGIN) {
  assert(['127.0.0.1', 'localhost'].includes(new URL(process.env.COMPARISON_ORIGIN).hostname));
  targets.push({ origin: process.env.COMPARISON_ORIGIN, label: 'after' });
}
const runs = Number(count);
assert(Number.isInteger(runs) && runs > 0 && runs <= 20, 'Use 1–20 samples per appearance');
const settings = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, cpuSlowdown: 4, latencyMs: 150,
  downloadBitsPerSecond: 1_600_000, uploadBitsPerSecond: 750_000, appearances: ['pocket', 'signal'], runs };
const bootstrap = await (await fetch(`${origin}/api/rates/bootstrap`)).json();
assert.equal(bootstrap.snapshot?.dataKind, 'market', 'Benchmark needs a saved public market snapshot');
assert(bootstrap.snapshot.quotes.GBP?.usdRate > 0 && bootstrap.snapshot.quotes.USD?.usdRate > 0);
for (const target of targets.slice(1)) {
  const candidate = await (await fetch(`${target.origin}/api/rates/bootstrap`)).json();
  assert.deepEqual(candidate, bootstrap, 'Both builds must serve the identical frozen public snapshot');
}
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const samples: Record<string, unknown>[] = [];
try {
  // Alternate appearances so one appearance is not always measured later.
  for (let run = 1; run <= runs; run++) for (const theme of settings.appearances) for (const target of run % 2 ? targets : [...targets].reverse()) {
    const context = await browser.newContext({ viewport: settings.viewport, deviceScaleFactor: settings.deviceScaleFactor,
      isMobile: true, hasTouch: true, locale: 'en-GB', timezoneId: 'Europe/London', reducedMotion: 'no-preference' });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: settings.latencyMs,
      downloadThroughput: settings.downloadBitsPerSecond / 8, uploadThroughput: settings.uploadBitsPerSecond / 8, connectionType: 'cellular3g' });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: settings.cpuSlowdown });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const responses: { url: string; encoding: string | undefined }[] = [];
    page.on('response', response => responses.push({ url: response.url(), encoding: response.headers()['content-encoding'] }));
    await page.addInitScript(theme => {
      // The only seeded state is the appearance. No saved rates, preferences,
      // service worker or HTTP cache is carried between fresh contexts.
      localStorage.setItem('noat-demo-device', JSON.stringify({ theme }));
      const marks = { interfaceReadyMs: null as number | null, ratesReadyMs: null as number | null,
        lcpMs: null as number | null, layoutShift: 0 };
      (window as any).__noatMeasure = marks;
      new PerformanceObserver(entries => { marks.lcpMs = entries.getEntries().at(-1)?.startTime ?? marks.lcpMs; })
        .observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(entries => {
        for (const entry of entries.getEntries() as any[]) if (!entry.hadRecentInput) marks.layoutShift += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
      const scan = () => {
        const base = document.querySelector<HTMLInputElement>('.base-paper input[data-amount="GBP"]');
        const output = document.querySelector<HTMLInputElement>('#watchlist input[data-amount="USD"]');
        const ready = !!base && !base.closest('[inert]') && !document.querySelector('.startup-screen');
        if (ready && marks.interfaceReadyMs === null) marks.interfaceReadyMs = performance.now();
        if (ready && output?.value && marks.ratesReadyMs === null) marks.ratesReadyMs = performance.now();
        if (marks.ratesReadyMs === null) requestAnimationFrame(scan);
      };
      requestAnimationFrame(scan);
    }, theme);
    await page.goto(target.origin, { waitUntil: 'commit' });
    await page.waitForFunction(() => typeof (window as any).__noatMeasure?.ratesReadyMs === 'number', undefined, { timeout: 60_000 });
    const first = await page.evaluate(() => {
      const marks = (window as any).__noatMeasure;
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter(entry => entry.responseEnd <= marks.ratesReadyMs)
        .map(entry => ({ path: new URL(entry.name).pathname + new URL(entry.name).search, startMs: entry.startTime,
          endMs: entry.responseEnd, wireBodyBytes: entry.encodedBodySize, decodedBytes: entry.decodedBodySize, transferBytes: entry.transferSize }));
      return { ...marks, fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
        documentBytes: { wireBodyBytes: navigation.encodedBodySize, decodedBytes: navigation.decodedBodySize, transferBytes: navigation.transferSize },
        resources, previousUsd: document.querySelector<HTMLInputElement>('#watchlist input[data-amount="USD"]')!.value,
        theme: document.body.dataset.design };
    });
    assert.equal(first.theme, theme);
    const editStartedMs = await page.evaluate(() => performance.now());
    await page.locator('.base-paper input[data-amount="GBP"]').fill('101');
    await page.waitForFunction(previous => {
      const output = document.querySelector<HTMLInputElement>('#watchlist input[data-amount="USD"]');
      return !!output?.value && output.value !== previous;
    }, first.previousUsd);
    const editedMs = await page.evaluate(() => performance.now());
    assert.equal(errors.length, 0, errors.join('\n'));
    const { previousUsd: _previous, ...timings } = first;
    const sample: Record<string, unknown> = { build: target.label, run, ...timings, editConfirmedMs: editedMs,
      editAutomationElapsedMs: editedMs - editStartedMs,
      wireBodyBytesToRates: first.documentBytes.wireBodyBytes + first.resources.reduce((sum, item) => sum + item.wireBodyBytes, 0),
      scriptWireBytesToRates: first.resources.filter(item => item.path.endsWith('.js')).reduce((sum, item) => sum + item.wireBodyBytes, 0),
      styleWireBytesToRates: first.resources.filter(item => item.path.endsWith('.css')).reduce((sum, item) => sum + item.wireBodyBytes, 0),
      indicesDataRequestsBeforeRates: first.resources.filter(item => item.path.startsWith('/api/indices')).length,
      compressedScriptResponses: responses.filter(item => item.url.endsWith('.js') && item.encoding).length, errors };
    // Inspect background installation only on the first run of each appearance.
    // This time is excluded from first-load metrics and is not timed as user work.
    if (run === 1) {
      await page.waitForFunction(() => !!navigator.serviceWorker.controller, undefined, { timeout: 90_000 });
      sample.offlineCache = await page.evaluate(async () => {
        const stores = await caches.keys();
        let entries = 0, decodedBytes = 0;
        for (const name of stores) {
          const cache = await caches.open(name);
          for (const key of await cache.keys()) {
            entries++;
            decodedBytes += (await (await cache.match(key))!.arrayBuffer()).byteLength;
          }
        }
        return { names: stores, entries, decodedBytes, inspectedAtMs: performance.now() };
      });
      await context.setOffline(true);
      await page.reload({ waitUntil: 'commit' });
      await page.waitForFunction(() => typeof (window as any).__noatMeasure?.ratesReadyMs === 'number', undefined, { timeout: 30_000 });
      sample.cachedOfflineReadyMs = await page.evaluate(() => (window as any).__noatMeasure.ratesReadyMs);
      assert.equal(await page.locator('.base-paper input[data-amount="GBP"]').inputValue(), '101', 'Offline reload must preserve the entered amount');
    }
    samples.push(sample);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify({ label, targets, measuredAt: new Date().toISOString(), browser: browser.version(), settings,
      snapshot: { revision: bootstrap.snapshot.revision, generatedAt: bootstrap.snapshot.generatedAt, currencies: bootstrap.catalog.length },
      limitations: ['Local server: excludes public DNS, TLS and geographic server latency.', 'Throttling is applied to the page target; service-worker background throughput is not a controlled speed measurement.',
        'Wire bytes count completed response bodies at the readiness mark, excluding in-flight bytes and HTTP headers.',
        'editAutomationElapsedMs includes automation/focus latency and is not an INP measurement.'], samples }, null, 2));
    console.log(`${target.label} ${theme} ${run}/${runs}: FCP ${Math.round(first.fcpMs ?? 0)}ms, interface ${Math.round(first.interfaceReadyMs)}ms, rates ${Math.round(first.ratesReadyMs)}ms, edit ${Math.round(editedMs)}ms`);
    await context.close();
  }
} finally { await browser.close(); }
const result = JSON.parse(await readFile(output, 'utf8'));
console.log(`Saved ${result.samples.length} fresh visits to ${output}`);
