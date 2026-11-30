import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import { populatedPreviews } from '../fixtures/history.ts';

for (const theme of ['pocket', 'signal']) test(`${theme}: source details live under About in both modules`, async ({ page }) => {
  await page.setViewportSize({ width: theme === 'pocket' ? 1280 : 390, height: 844 });
  await page.addInitScript(theme => {
    localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR'] }, device: { theme, bases: ['GBP'], amounts: {}, previewRange: '7D' } }));
    localStorage.setItem('noat-demo-device', JSON.stringify({ theme }));
  }, theme);
  // The original chart fixtures represent the supported older-backend protocol.
  await page.route('**/api/rates/packs?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/bootstrap', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/latest', r => r.fulfill({ json: fixtureSnapshot }));
  await page.route('**/api/catalog', r => r.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/previews?*', r => {
    const params = new URL(r.request().url()).searchParams;
    return r.fulfill({ json: populatedPreviews(params.get('symbols')!.split(','), params.get('base')!) });
  });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?module=converter');
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('37.25');
  await page.getByRole('button', { name: 'Chart for EUR', exact: true }).click();
  const chart = page.getByRole('dialog', { name: 'GBP to EUR history' });
  await expect(chart.locator('.chart-coverage')).toContainText('8/8 samples');
  await chart.locator('.chart-details > summary').click();
  await expect(chart).not.toContainText(/Frankfurter|Finnhub|Open Exchange Rates|Sources/);
  await chart.getByRole('button', { name: 'Close chart', exact: true }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await page.getByRole('button', { name: /^Data sources/ }).click();
  const sources = page.getByRole('dialog', { name: 'Data sources', exact: true });
  await expect(page.locator('dialog:modal')).toHaveCount(1);
  for (const name of ['Finnhub', 'Open Exchange Rates', 'Frankfurter', 'European Central Bank (ECB)']) await expect(sources.getByRole('link', { name, exact: true })).toBeVisible();
  await sources.locator('.history-provenance > summary').click();
  await expect(sources.locator('.history-provenance')).toContainText('Frankfurter · USD cross');
  await expect(sources.locator('.history-provenance')).toContainText('GBP/EUR');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'About Noat', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Data sources/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('37.25');

  await page.goto('/indices');
  await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  await expect(page.locator('#indices-page')).not.toContainText(/ECB|Source:|European Central Bank/);
  await page.getByRole('button', { name: 'What does the index mean?', exact: true }).click();
  const explanation = page.getByRole('dialog', { name: 'What does the index mean?', exact: true });
  await expect(explanation).toContainText('1999 Q1');
  await expect(explanation).not.toContainText(/ECB|European Central Bank/);
  await page.getByRole('button', { name: 'Back to About', exact: true }).click();
  await page.getByRole('button', { name: /^Data sources/ }).click();
  await expect(sources).toContainText('European Central Bank');
  await expect(sources.locator('.dates')).toContainText('Coverage');
  await page.getByRole('button', { name: 'Close Data sources', exact: true }).click();
  await expect(page.getByRole('button', { name: 'What does the index mean?', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'About Noat', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Privacy policy/ })).toHaveAttribute('href', '/privacy');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
