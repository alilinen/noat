import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import type { Snapshot } from '../../src/lib/domain/rates.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import { populatedPreviews } from '../fixtures/history.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) test(`${theme} ${width}: original row metadata uses real history and feed cadence`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(theme => localStorage.setItem('noat-device', JSON.stringify({ v: 2,
    preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR', 'JPY', 'CAD', 'GBP'] },
    device: { theme, previewRange: '7D', bases: ['GBP', 'EUR'], amounts: {} }
  })), theme);
  const at = new Date().toISOString();
  const snapshot: Snapshot = { ...fixtureSnapshot, dataKind: 'market', generatedAt: at,
    quotes: Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code,
      quote.source === 'identity' ? quote : code === 'JPY'
        ? { assetCode: code, usdRate: quote.usdRate, source: 'frankfurter', sourceSymbol: code, cadence: 'daily', timePrecision: 'date', observedOn: at.slice(0, 10), receivedAt: at }
        : { assetCode: code, usdRate: quote.usdRate, source: code === 'EUR' ? 'oxr' : 'finnhub', sourceSymbol: 'OANDA:' + code + '_USD', cadence: code === 'EUR' ? 'hourly' : 'streaming', timePrecision: 'timestamp', observedAt: at, receivedAt: at }
    ])) };
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot } }));
  // The original chart fixtures represent the supported older-backend protocol.
  await page.route('**/api/rates/packs?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/previews?*', route => {
    const params = new URL(route.request().url()).searchParams;
    const batch = populatedPreviews(params.get('symbols')!.split(','), params.get('base')!);
    if (batch.series.CAD) {
      batch.series.CAD.series.points = [];
      batch.series.CAD.series.coverage = { from: null, to: null, available: 0, expected: 0 };
    }
    if (batch.series.EUR) {
      const points = batch.series.EUR.series.points;
      const values = points.map(point => point.value!).reverse();
      points.forEach((point, i) => { point.value = values[i]; point.reference!.rate = values[i]; });
    }
    return route.fulfill({ json: batch });
  });
  await page.goto('/');
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  const usd = page.locator('.currency-item[data-code="USD"]');
  const eur = page.locator('.currency-item[data-code="EUR"]');
  await expect(usd.locator('.row-change')).toContainText('+6.09%');
  await expect(usd.locator('.row-change')).toHaveClass(/positive/);
  await expect(usd.locator('.rate-cadence')).toContainText('Live');
  await expect(eur.locator('.row-change')).toContainText('−5.74%');
  await expect(eur.locator('.row-change')).toHaveClass(/negative/);
  await expect(eur.locator('.rate-cadence')).toContainText('Hourly');
  await expect(page.locator('[data-code="JPY"] .rate-cadence')).toContainText('Daily');
  await expect(page.locator('[data-code="CAD"] .row-change')).not.toContainText('%');
  await expect(page.locator('.currency-item[data-code="GBP"] .rate-summary')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'USD amount', exact: true }).fill('20.');
  await expect(usd.locator('.row-change')).toContainText('+6.09%');
  await expect(usd.locator('.rate-cadence')).toContainText('Live');
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.watchlist').screenshot({ path: info.outputPath('metadata.png') });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const amount = await usd.locator('.row-amount').boundingBox(), detail = await usd.locator('.rate-summary').boundingBox();
  expect(detail!.y).toBeGreaterThanOrEqual(amount!.y + amount!.height - 1);
  await usd.getByRole('button', { name: 'Chart for USD', exact: true }).click();
  await expect(page.getByRole('button', { name: '7D', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Close chart', exact: true }).click();
  await page.getByRole('button', { name: 'Use Euro as base', exact: true }).click();
  await expect(usd.locator('.rate-cadence')).toContainText('Hourly');
  await expect(eur.locator('.rate-summary')).toHaveCount(0);
  await page.evaluate(() => dispatchEvent(new Event('offline')));
  await expect(usd.locator('.rate-cadence')).toContainText('Saved');
  await page.getByRole('textbox', { name: 'USD amount', exact: true }).fill('10');
  await expect(page.getByRole('textbox', { name: 'EUR amount', exact: true })).toHaveValue('9.20');
});
