// Fresh direct visits to the production Indices route, using the converter benchmark profile.
// Usage: CHROME_EXECUTABLE=... node scripts/measure-indices-load.ts ORIGIN OUTPUT [RUNS]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { chromium } from '@playwright/test';

const [origin = 'http://127.0.0.1:4208', output = '/tmp/noat-indices-direct.json', count = '5'] = process.argv.slice(2);
assert(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Only measure a local production server');
const targets = [{ origin, label: 'before' }];
for (const [name, label] of [['COMPARISON_ORIGIN', 'after'], ['PROTOTYPE_ORIGIN', 'uplot']]) {
  const candidate = process.env[name];
  if (candidate) { assert(['127.0.0.1', 'localhost'].includes(new URL(candidate).hostname)); targets.push({ origin: candidate, label }); }
}
const runs = Number(count);
assert(Number.isInteger(runs) && runs > 0 && runs <= 20);
const settings = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, cpuSlowdown: 4, latencyMs: 150,
  downloadBitsPerSecond: 1_600_000, uploadBitsPerSecond: 750_000, appearances: ['pocket', 'signal'], runs };
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const samples: Record<string, unknown>[] = [];
try {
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
    await page.addInitScript(theme => {
      localStorage.setItem('noat-demo-device', JSON.stringify({ theme }));
      const marks = { listReadyMs: null as number | null, historyReadyMs: null as number | null,
        chartReadyMs: null as number | null, lcpMs: null as number | null, layoutShift: 0 };
      (window as any).__noatMeasure = marks;
      new PerformanceObserver(entries => { marks.lcpMs = entries.getEntries().at(-1)?.startTime ?? marks.lcpMs; })
        .observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver(entries => {
        for (const entry of entries.getEntries() as any[]) if (!entry.hadRecentInput) marks.layoutShift += entry.value;
      }).observe({ type: 'layout-shift', buffered: true });
      const scan = () => {
        const main = document.querySelector<HTMLElement>('#indices-page');
        if (main?.dataset.indicesReady === 'true' && marks.listReadyMs === null) marks.listReadyMs = performance.now();
        if (main?.dataset.indicesHistoryReady === 'true' && marks.historyReadyMs === null) marks.historyReadyMs = performance.now();
        const plot = document.querySelector<HTMLElement>('.trend-chart-wrap[data-chart-ready="true"] canvas');
        if (marks.historyReadyMs !== null && plot && plot.getBoundingClientRect().width > 0 && marks.chartReadyMs === null) marks.chartReadyMs = performance.now();
        if (marks.chartReadyMs === null) requestAnimationFrame(scan);
      };
      requestAnimationFrame(scan);
    }, theme);
    await page.goto(`${target.origin}/indices?period=1M&chart=trend`, { waitUntil: 'commit' });
    await page.waitForFunction(() => typeof (window as any).__noatMeasure?.chartReadyMs === 'number', undefined, { timeout: 90_000 });
    const sample = await page.evaluate(() => {
      const marks = (window as any).__noatMeasure;
      const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      const resources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
        .filter(entry => entry.responseEnd <= marks.chartReadyMs)
        .map(entry => ({ path: new URL(entry.name).pathname + new URL(entry.name).search, startMs: entry.startTime,
          endMs: entry.responseEnd, wireBodyBytes: entry.encodedBodySize, decodedBytes: entry.decodedBodySize }));
      return { ...marks, fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
        documentBytes: { wireBodyBytes: navigation.encodedBodySize, decodedBytes: navigation.decodedBodySize }, resources,
        theme: document.querySelector('#indices-page')?.getAttribute('data-design') ?? document.body.dataset.design };
    });
    assert.equal(errors.length, 0, errors.join('\n'));
    assert.equal(sample.theme, theme);
    assert(!sample.resources.some((r: { path: string }) => r.path.startsWith('/api/rates/')), 'Indices must not start converter-rate requests');
    samples.push({ build: target.label, run, ...sample, errors,
      wireBodyBytesToChart: sample.documentBytes.wireBodyBytes + sample.resources.reduce((sum: number, r: any) => sum + r.wireBodyBytes, 0),
      apiDecodedBytes: sample.resources.filter((r: any) => r.path.startsWith('/api/indices/')).reduce((sum: number, r: any) => sum + r.decodedBytes, 0) });
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify({ measuredAt: new Date().toISOString(), browser: browser.version(), settings, targets,
      limitations: ['Local server excludes public DNS/TLS/geographic latency.',
        'Cold browser state; page-level CPU/network throttling. Shared server data caches may be warm.',
        'Readiness is observed on animation frames after both loaded-data flags and an initialized visible canvas; no user interaction is required.'], samples }, null, 2));
    console.log(`${target.label} indices ${theme} ${run}/${runs}: list ${Math.round(sample.listReadyMs)}ms, history ${Math.round(sample.historyReadyMs)}ms, chart ${Math.round(sample.chartReadyMs)}ms`);
    await context.close();
  }
} finally { await browser.close(); }
