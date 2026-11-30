import { expect, test } from '../fixtures/existing-device.ts';
import { type WebSocketRoute } from '@playwright/test';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { buildIntraday, bucketAt, type Checkpoint } from '../../src/lib/domain/history.ts';
import { USD_IDENTITY, type Snapshot } from '../../src/lib/domain/rates.ts';
import { populatedPreviews } from '../fixtures/history.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) test(`${theme} ${width}: saved live quotes update charts without losing the selected view`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  const end = bucketAt(Date.now());
  const checkpoints: Checkpoint[] = Array.from({ length: 193 }, (_, i) => {
    const bucket = end - (192 - i) * 900000, capturedAt = new Date(bucket).toISOString();
    return { bucket, capturedAt, snapshot: { schemaVersion: 1, revision: i + 1, dataKind: 'market', generatedAt: capturedAt,
      quotes: Object.fromEntries(pocketAssets.map((asset, n) => [asset.code, asset.code === 'USD' ? USD_IDENTITY : {
        assetCode: asset.code, usdRate: .8 + n * .1 + Math.sin(i / 8) * .01,
        source: 'finnhub', sourceSymbol: `OANDA:USD_${asset.code}`, cadence: 'streaming', timePrecision: 'timestamp', observedAt: capturedAt, receivedAt: capturedAt
      }])) } satisfies Snapshot };
  });
  const initial = checkpoints.at(-1)!.snapshot;
  let stream: WebSocketRoute | undefined;
  let intradayReads = 0;
  const external: string[] = [];
  page.on('request', request => { if (/finnhub\.io/.test(request.url())) external.push(request.url()); });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: initial }));
  await page.route('**/api/rates/previews?*', route => {
    const p = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: populatedPreviews(p.get('symbols')!.split(','), p.get('base')!) });
  });
  await page.route('**/api/rates/intraday?*', route => {
    intradayReads++;
    const p = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: buildIntraday(checkpoints, p.get('base')!, p.get('symbols')!.split(','), '24H', end) });
  });
  await page.routeWebSocket('**/api/rates/stream', socket => { stream = socket; socket.send(JSON.stringify({ type: 'snapshot', snapshot: initial })); });
  await page.goto('/');
  const preview = page.getByRole('button', { name: 'Chart for EUR', exact: true });
  await expect(preview).toHaveAttribute('data-range', '24H');
  const previewBefore = await preview.locator('polyline').first().getAttribute('points');
  await preview.click();
  const panel = page.getByRole('dialog', { name: 'GBP to EUR history' });
  await expect(panel.locator('.chart-loading')).toHaveCount(0);
  const plot = panel.locator('canvas').first(); await expect(plot).toBeVisible();
  await plot.hover({ position: { x: 130, y: 100 } }); await page.mouse.wheel(0, -300); await page.mouse.move(0, 0);
  const box = (await plot.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 80); await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 120, { steps: 10 }); await page.mouse.up(); await page.mouse.move(0, 0);
  const caption = panel.locator('.chart-selection-caption'); await expect(caption).toContainText('Selected');
  const period = await caption.innerText();
  const start = panel.getByRole('button', { name: 'Resize selection start', exact: true });
  const finish = panel.getByRole('button', { name: 'Resize selection end', exact: true });
  const x1 = (await start.boundingBox())!.x, x2 = (await finish.boundingBox())!.x;
  const canvasBefore = await plot.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const reads = intradayReads;
  await expect.poll(() => !!stream).toBe(true);
  const at = new Date().toISOString();
  stream!.send(JSON.stringify({ type: 'delta', schemaVersion: 1, previousRevision: initial.revision, revision: initial.revision + 1,
    generatedAt: at, quotes: { GBP: { ...initial.quotes.GBP, usdRate: .95, observedAt: at, receivedAt: at } } }));
  await expect.poll(() => preview.locator('polyline').first().getAttribute('points')).not.toBe(previewBefore);
  await expect.poll(() => plot.evaluate((el: HTMLCanvasElement) => el.toDataURL())).not.toBe(canvasBefore);
  await expect(caption).toHaveText(period);
  await expect.poll(async () => (await start.boundingBox())!.x).toBeCloseTo(x1, 0);
  await expect.poll(async () => (await finish.boundingBox())!.x).toBeCloseTo(x2, 0);
  expect(intradayReads).toBe(reads);
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});
