import { populatedPreviews } from '../fixtures/history.ts';
import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { buildIntraday } from '../../src/lib/domain/history.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import type { Snapshot } from '../../src/lib/domain/rates.ts';

for (const appearance of ['pocket', 'signal']) for (const motion of ['no-preference', 'reduce'] as const) test(`history anchors, layouts and focus in ${appearance}, ${motion}`, async ({ page, context }) => {
  await page.emulateMedia({ reducedMotion: motion });
  const queries: URL[] = [];
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/api/rates/previews?*', r => { const u=new URL(r.request().url());return r.fulfill({json:populatedPreviews(u.searchParams.get('symbols')!.split(','),u.searchParams.get('base')!,3)}); });
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  // This suite exercises the compatibility history API. Reusable packs have
  // their own production/offline tests; explicitly model an older backend here.
  await page.route('**/api/rates/packs?*', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: { ...fixtureSnapshot, dataKind: 'market' } }));
  const referenceQueries: URL[] = [];
  await page.route('**/api/rates/history?*', route => {
    const url = new URL(route.request().url()); referenceQueries.push(url);
    const base = url.searchParams.get('base')!, target = url.searchParams.get('target')!, range = url.searchParams.get('range')!;
    const points = ['2026-11-16','2026-11-17','2026-11-18'].map(observedOn => ({
      time: observedOn + 'T00:00:00.000Z', value: 1.15, capturedAt: '2026-11-18T12:00:00.000Z', carried: false,
      sourceKey: 'frankfurter-usd-cross:' + base + '/' + target,
      reference: { policy: 'frankfurter-usd-cross', base, quote: target, rate: 1.15, observedOn }
    }));
    return route.fulfill({ json: { schemaVersion: 1, generatedAt: '2026-11-18T12:00:00.000Z', requested: { from: '2026-11-16', to: '2026-11-18', group: range === '5Y' ? 'week' : range === 'Max' ? 'month' : 'day' },
      series: { base, target, range, points, change: null, coverage: { from: points[0].time, to: points[2].time, available: 3, expected: 3 } } } });
  });
  await page.route('**/api/rates/intraday?*', route => {
    const url = new URL(route.request().url()); queries.push(url);
    const end = Math.floor(Date.now() / 900000) * 900000;
    const samples = Array.from({ length: 193 }, (_, i) => {
      const bucket = end - (192 - i) * 900000, time = new Date(bucket).toISOString();
      const quotes = Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code, quote.source === 'identity' ? quote : { ...quote, observedAt: time, receivedAt: time }]));
      return { bucket, capturedAt: time, snapshot: { ...fixtureSnapshot, dataKind: 'market', quotes } as Snapshot };
    });
    return route.fulfill({ json: buildIntraday(samples, url.searchParams.get('base')!, url.searchParams.get('symbols')!.split(','), '24H', end) });
  });
  await page.goto('/');
  if (appearance === 'signal') {
    await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  }
  const spark = page.getByRole('button', { name: 'Chart for EUR', exact: true });
  await expect(spark).toBeVisible();
  await expect(spark).toHaveAttribute('data-range','24H');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('textbox', { name: 'EUR amount', exact: true }).fill('50');
  await spark.click();
  const chart = page.getByRole('dialog', { name: 'GBP to EUR history' });
  await expect(chart).toBeVisible();
  await expect(chart.locator('.quote-caption')).toContainText('For 1 GBP');
  await chart.getByText('Details', { exact: true }).click();
  await expect(chart.getByText('0 carried', { exact: false })).toBeVisible();
  await expect(chart.getByRole('button', { name: '24H', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(chart.locator('canvas').first()).toBeVisible();
  await chart.locator('.chart-details').evaluate((el: HTMLDetailsElement) => el.open = false);
  if (motion === 'no-preference') await page.screenshot({ path: `/private/tmp/noat11-${appearance}-desktop.png` });
  await chart.getByText('Details', { exact: true }).click();
  await chart.getByRole('button', { name: '24H', exact: true }).click();
  await expect(chart.getByText('97/97 samples', { exact: false })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(chart).toHaveCount(0); await expect(spark).toBeFocused();
  expect(queries).toHaveLength(1);
  expect(queries[0].searchParams.get('base')).toBe('GBP');
  await spark.click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(chart).toBeVisible();
  expect(await chart.evaluate(el => el.matches(':modal'))).toBe(true);
  if (motion === 'no-preference') await page.screenshot({ path: `/private/tmp/noat11-${appearance}-mobile.png` });
  for (const name of ['24H','7D','1M','1Y','5Y','Max']) await expect(chart.getByRole('button', { name, exact: true })).toBeInViewport();
  await chart.getByText('Details', { exact: true }).click();
  for (const range of ['7D','1M','1Y','5Y','Max']) {
    await chart.getByRole('button', { name: range, exact: true }).click();
    await expect(chart.getByRole('button', { name: range, exact: true })).toHaveAttribute('aria-pressed','true');
    await expect(chart.getByText('3/3 samples', { exact: false })).toBeVisible();
    await expect(chart.locator('.chart-note')).toBeVisible();
    await expect(chart.getByText('Period low', { exact: true })).toBeVisible();
    await expect(chart.getByText('Period high', { exact: true })).toBeVisible();
  }
  expect(referenceQueries).toHaveLength(4);
  await chart.getByRole('button', { name: '1M', exact: true }).click();
  await expect(chart.getByRole('status')).toContainText('Saved ·');
  expect(referenceQueries).toHaveLength(4);
  await page.keyboard.press('Escape');
  await expect(chart).toHaveCount(0); await expect(spark).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Options for EUR', exact: true }).click();
  await page.getByRole('button', { name: 'Show chart for EUR', exact: true }).click();
  await expect(chart).toBeVisible();
  await chart.getByRole('button', { name: 'Close chart', exact: true }).click();
  await expect(spark).toBeFocused();
  await spark.click();
  await page.getByRole('button', { name: 'Use US dollar as base', exact: true }).click();
  const usdChart = page.getByRole('dialog', { name: 'USD to EUR history' });
  await expect(usdChart).toBeVisible();
  await expect(usdChart.locator('.quote-caption')).toContainText('For 1 USD');
  await expect(usdChart.getByText('Loading history…', { exact: true })).toHaveCount(0);
  await usdChart.getByText('Details', { exact: true }).click();
  for (const range of ['7D','1M','1Y','5Y','Max']) {
    await usdChart.getByRole('button', { name: range, exact: true }).click();
    await expect(usdChart.getByText('3/3 samples', { exact: false })).toBeVisible();
  }
  expect(referenceQueries).toHaveLength(8);
  expect(referenceQueries.at(-1)?.searchParams.get('base')).toBe('USD');
  await page.getByRole('textbox', { name: 'EUR amount', exact: true }).fill('123');
  await expect(usdChart.locator('.quote-caption')).toContainText('For 1 USD');
  expect(referenceQueries).toHaveLength(8);
  await usdChart.getByRole('button', { name: 'Close chart', exact: true }).click();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.unrouteAll();
  await page.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }); });
  await context.setOffline(true);
  await page.reload();
  await spark.click();
  await expect(page.getByRole('dialog', { name: 'USD to EUR history' })).toContainText('Saved ·');
  await page.getByRole('dialog').getByText('Details', { exact: true }).click();
  await expect(page.getByRole('dialog').getByText('97/97 samples', { exact: false })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Max', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('Saved ·');
  await expect(page.getByRole('dialog').getByText('3/3 samples', { exact: false })).toBeVisible();
  expect(errors).toEqual([]);
});
