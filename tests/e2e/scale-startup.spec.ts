import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { buildIntraday, bucketAt, type Checkpoint } from '../../src/lib/domain/history.ts';
import { USD_IDENTITY, type Snapshot, type Quote } from '../../src/lib/domain/rates.ts';
import { populatedPreviews } from '../fixtures/history.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) test(`${theme} ${width}: one startup request and connected 24H observations`, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 });
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  const now = Date.now(), end = bucketAt(now), requests: string[] = [];
  const snapshot: Snapshot = { schemaVersion: 1, revision: 1, dataKind: 'market', generatedAt: new Date(now).toISOString(),
    quotes: Object.fromEntries(pocketAssets.map((a, i): [string, Quote] => [a.code, a.code === 'USD' ? USD_IDENTITY : { assetCode: a.code, usdRate: .8 + i * .1, source: 'oxr', sourceSymbol: a.code, cadence: 'hourly', timePrecision: 'timestamp', observedAt: new Date(now).toISOString(), receivedAt: new Date(now).toISOString() }])) };
  const captures: Checkpoint[] = Array.from({ length: 97 }, (_, i) => {
    const bucket = end - (96 - i) * 900000, stamp = new Date(bucket).toISOString();
    const observed = new Date(Math.floor(bucket / 3600000) * 3600000).toISOString();
    return { bucket, capturedAt: stamp, snapshot: { ...snapshot, generatedAt: stamp, quotes: Object.fromEntries(pocketAssets.map((a, n): [string, Quote] => [a.code, a.code === 'USD' ? USD_IDENTITY : {
      assetCode: a.code, usdRate: .8 + n * .1 + Math.sin(Math.floor(i / 4) / 3) * .02,
      source: i < 50 ? 'oxr' : 'finnhub', sourceSymbol: a.code, cadence: i < 50 ? 'hourly' : 'streaming', timePrecision: 'timestamp', observedAt: i < 50 ? observed : stamp, receivedAt: stamp
    }])) } };
  }).filter((_, i) => i !== 40);
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) requests.push(new URL(request.url()).pathname); });
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot } }));
  await page.route('**/api/rates/previews?*', route => { const p = new URL(route.request().url()).searchParams; return route.fulfill({ json: populatedPreviews(p.get('symbols')!.split(','), p.get('base')!) }); });
  await page.route('**/api/rates/intraday?*', route => { const p = new URL(route.request().url()).searchParams; return route.fulfill({ json: buildIntraday(captures, p.get('base')!, p.get('symbols')!.split(','), '24H', end) }); });
  await page.routeWebSocket('**/api/rates/stream', socket => socket.send(JSON.stringify({ type: 'snapshot', snapshot })));
  await page.goto('/');
  const preview = page.getByRole('button', { name: 'Chart for EUR', exact: true });
  await expect(page.getByRole('status', { name: 'Loading Noat', exact: true })).toHaveCount(0);
  await expect(preview.locator('polyline')).toHaveCount(1);
  await expect(preview.locator('circle')).toHaveCount(0);
  expect(requests.filter(path => path === '/api/rates/bootstrap')).toHaveLength(1);
  expect(requests.filter(path => path === '/api/catalog' || path === '/api/rates/latest')).toHaveLength(0);
  await preview.click();
  const chart = page.getByRole('dialog', { name: 'GBP to EUR history' });
  await expect(chart.locator('canvas').first()).toBeVisible();
  await expect(chart.getByText('24-hour chart data unavailable', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: `.scratch/load/connected-${theme}-${width}.png` });
});
