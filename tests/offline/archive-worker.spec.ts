import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import { reusablePackFixture } from '../fixtures/history.ts';
import { createHash } from 'node:crypto';

for (const theme of ['pocket', 'signal']) test(`${theme}: stored packs render in a browser worker and charts survive offline reload`, async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.addInitScript(theme => {
    if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-device', JSON.stringify({ v: 2,
      preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR'] }, device: { theme, bases: ['GBP', 'USD'], previewRange: '7D', amounts: {} }
    }));
  }, theme);
  const errors: string[] = [], workers: string[] = [], legacy: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('worker', worker => workers.push(worker.url()));
  page.on('request', request => { if (/\/api\/rates\/(archive|history|previews)\?/.test(request.url())) legacy.push(request.url()); });
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot: { ...fixtureSnapshot, dataKind: 'market' } } }));
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  const published = new Map<string, string>(), year = new Date().getUTCFullYear(), period = `${year-5}:${year-1}`;
  for(const code of ['GBP','EUR']) {
    const pack = {v:2,code,period,fetchedAt:new Date().toISOString(),values:[ [`${year-1}-11-01`, code==='GBP'?.8:.9], [`${year-1}-11-02`,code==='GBP'?.8:.91] ]};
    const body=JSON.stringify(pack), hash=createHash('sha256').update(body).digest('hex');
    published.set(`/history/v2/packs/${code}/${period.replace(':','-')}.${hash}.json`,body);
    published.set(`/history/v2/${code}/index.json`,JSON.stringify({v:2,code,through:year-1,generatedAt:new Date().toISOString(),packs:{[period]:hash}}));
  }
  let staticReads=0;
  await page.route('**/history/v2/**',route=>{
    staticReads++;const body=published.get(new URL(route.request().url()).pathname);
    return route.fulfill({status:body?200:404,contentType:'application/json',body:body??'{}'});
  });
  await page.route('**/api/rates/packs?*', route => {
    const p = new URL(route.request().url()).searchParams, now = Date.now();
    return route.fulfill({ json: reusablePackFixture(p.get('period')!, p.get('symbols')!.split(','), 100, now) });
  });
  await page.goto('/');
  const spark = page.getByRole('button', { name: 'Chart for EUR', exact: true });
  await expect(spark.locator('polyline')).toHaveCount(1);
  expect(workers.some(url => url.includes('history-worker'))).toBe(true);
  await spark.click();
  let chart = page.getByRole('dialog', { name: 'GBP to EUR history' });
  await chart.getByRole('button', { name: '1M', exact: true }).click();
  await expect(chart.locator('.chart-stats')).toContainText('1.2488');
  await expect(chart.locator('canvas').first()).toBeVisible();
  await chart.getByRole('button', { name: '5Y', exact: true }).click();
  await expect(chart.locator('.chart-stats')).toContainText('1.2488');
  expect(staticReads).toBe(4);
  await chart.getByRole('button', { name: 'Close chart' }).click();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // IndexedDB history remains in the existing validated format, independent of
  // the new server transport and worker computation.
  await page.unrouteAll();
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await context.setOffline(true);
  await page.reload();
  await spark.click();
  chart = page.getByRole('dialog', { name: 'GBP to EUR history' });
  await chart.getByRole('button', { name: '5Y', exact: true }).click();
  await expect(chart.locator('.chart-stats')).toContainText('1.2488');
  await expect(chart.locator('canvas').first()).toBeVisible();
  expect(legacy).toEqual([]);
  expect(errors).toEqual([]);
});
