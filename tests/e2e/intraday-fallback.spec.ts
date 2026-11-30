import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { buildIntraday, bucketAt } from '../../src/lib/domain/history.ts';
import type { Snapshot } from '../../src/lib/domain/rates.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import { populatedPreviews } from '../fixtures/history.ts';
for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) test(`${theme} ${width}: daily updates produce one flat latest-rate line`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
  await page.route('**/api/rates/previews?*', route => {
    const p = new URL(route.request().url()).searchParams;
    return route.fulfill({ json: populatedPreviews(p.get('symbols')!.split(','), p.get('base')!) });
  });
  await page.route('**/api/rates/intraday?*', route => {
    const p = new URL(route.request().url()).searchParams, end = bucketAt(Date.now());
    const checkpoints = [end - 86400000, end].map((bucket, i) => {
      const capturedAt = new Date(bucket).toISOString();
      const snapshot: Snapshot = { ...fixtureSnapshot, generatedAt: capturedAt, quotes: Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code, quote.source === 'identity' ? quote : {
        assetCode: code, usdRate: quote.usdRate * (1 + i * .01), source: 'frankfurter', cadence: 'daily', sourceSymbol: code,
        timePrecision: 'date', observedOn: capturedAt.slice(0, 10), receivedAt: capturedAt
      }])) };
      return { bucket, capturedAt, snapshot };
    });
    return route.fulfill({ json: buildIntraday(checkpoints, p.get('base')!, p.get('symbols')!.split(','), '24H', end) });
  });
  await page.goto('/');
  const preview = page.getByRole('button', { name: 'Chart for USD', exact: true });
  await expect(preview).toHaveAttribute('data-range', '24H');
  await expect(preview.locator('polyline')).toHaveAttribute('points', '4,16 88,16');
  await expect(preview.locator('circle')).toHaveCount(0);
  await expect(page.locator('[data-code="USD"] .row-change')).toHaveAttribute('title', '24H change unavailable');
  await expect(page.locator('[data-code="USD"] .row-change')).not.toContainText('%');
  await preview.click();
  await expect(page.locator('.chart-loading')).toHaveCount(0);
  await expect(page.getByText('24-hour chart data unavailable', { exact: true })).toBeVisible();
  await expect(page.locator('.chart-stats')).not.toContainText('0.00%');
  await expect(page.locator('.chart-details')).toHaveCount(0);
  await page.getByRole('button', { name: 'Use base amount', exact: true }).click();
  await page.getByRole('button', { name: 'Switch chart to USD / GBP', exact: true }).click();
  await expect(page.getByText('24-hour chart data unavailable', { exact: true })).toBeVisible();
  await page.screenshot({ path: info.outputPath('flat-chart.png') });
});
