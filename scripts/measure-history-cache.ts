// Compare the same stored fixture through the baseline and current cache implementations.
// Usage: CHROME_EXECUTABLE=... node scripts/measure-history-cache.ts BASELINE_CHECKOUT OUTPUT
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { chromium } from '@playwright/test';
import { historyAssets, populatedHistory } from '../tests/fixtures/history.ts';
const [baseline, output = '/tmp/noat-history-cache-comparison.json'] = process.argv.slice(2);
assert(baseline, 'Provide the baseline source checkout');
const versions = [{ name: 'before', root: resolve(baseline) }, { name: 'after', root: resolve('.') }];
const sources = new Map<string, string>();
const probes = await mkdtemp(join(tmpdir(), 'noat-cache-probes-'));
for (const version of versions) {
  const entry = join(probes, version.name + '.ts');
  await writeFile(entry, `export { readHistoryCache, saveHistoryCache } from ${JSON.stringify(version.root + '/src/lib/storage/public-cache.ts')}; export { parseIntraday } from ${JSON.stringify(version.root + '/src/lib/domain/history.ts')};`);
  const result = await build({ configFile: false, logLevel: 'silent', build: { write: false, minify: false,
    lib: { entry, formats: ['es'], fileName: 'probe' } } });
  const built = Array.isArray(result) ? result[0] : result;
  assert('output' in built);
  const chunk = built.output.find(file => file.type === 'chunk'); assert(chunk?.type === 'chunk');
  sources.set(version.name, chunk.code);
}
const fixture = populatedHistory(historyAssets.slice(0, 12).map(asset => asset.code), 'GBP', Date.parse('2026-11-27T12:00:00Z'));
const entries = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`/api/rates/intraday?base=GBP&batch=${i}&range=48H`, { data: fixture, fetchedAt: 1000 + i }]));
const legacy = { schemaVersion: 1, entries };
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
const samples: unknown[] = [];
try {
  for (let run = 1; run <= 3; run++) for (const version of run % 2 ? versions : [...versions].reverse()) {
    const context = await browser.newContext();
    await context.route('**/*', route => route.fulfill({ contentType: route.request().url().endsWith('.js') ? 'text/javascript' : 'text/html',
      body: route.request().url().endsWith('.js') ? sources.get(version.name)! : '<!doctype html><title>Cache measurement</title>' }));
    const page = await context.newPage(); const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await page.goto('http://127.0.0.1:14225/cache-measurement');
    const sample = await page.evaluate(async legacy => {
      const opened = indexedDB.open('keyval-store'); opened.onupgradeneeded = () => opened.result.createObjectStore('keyval');
      await new Promise<void>(resolve => opened.onsuccess = () => resolve());
      const tx = opened.result.transaction('keyval', 'readwrite'); tx.objectStore('keyval').put(legacy, 'noat-public-history-v1');
      await new Promise<void>(resolve => tx.oncomplete = () => resolve()); opened.result.close();
      const url = '/probe.js', api = await import(url), key = Object.keys(legacy.entries)[0];
      let time = performance.now();
      const first = await api.readHistoryCache(key, api.parseIntraday, 1000, 2000);
      const firstReadMs = performance.now() - time;
      if (!first?.data) throw new Error('Cache fixture failed validation');
      const readMs: number[] = [], writeMs: number[] = [];
      for (let i = 0; i < 10; i++) {
        time = performance.now(); const read = await api.readHistoryCache(key, api.parseIntraday, 1000, 2000);
        readMs.push(performance.now() - time);
        if (JSON.stringify(read.data) !== JSON.stringify(first.data)) throw new Error('Read changed cached history');
      }
      for (let i = 0; i < 5; i++) {
        time = performance.now(); await api.saveHistoryCache(key, first.data, api.parseIntraday, 3000 + i);
        writeMs.push(performance.now() - time);
      }
      return { firstReadMs, readMs, writeMs };
    }, legacy);
    samples.push({ version: version.name, run, ...sample });
    console.log(`${version.name} ${run}: first read ${sample.firstReadMs.toFixed(1)}ms, selected read ${sample.readMs[0].toFixed(1)}ms`);
    await context.close();
  }
  await writeFile(output, JSON.stringify({ browser: browser.version(), cpuSlowdown: 4, records: 8,
    legacyBytes: Buffer.byteLength(JSON.stringify(legacy)), selectedBytes: Buffer.byteLength(JSON.stringify(fixture)),
    limitations: ['Synthetic but schema-valid 12-currency / 193-capture histories.', 'First after-read includes one-time legacy migration; subsequent reads do not.', 'Local browser storage timing, not network or whole-app startup.'], samples }, null, 2));
} finally { await browser.close(); }
