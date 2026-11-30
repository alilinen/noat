import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('Pocket opens without invented rates, retries, and keeps the last edited input through focus changes', async ({ page }) => {
  let ready = false;
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => ready
    ? route.fulfill({ json: fixtureSnapshot })
    : route.fulfill({ status: 503, json: { error: 'Rates unavailable' } }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('100');
  const usd = page.getByRole('textbox', { name: 'USD amount', exact: true });
  const eur = page.getByRole('textbox', { name: 'EUR amount', exact: true });
  await expect(usd).toHaveValue('');
  await expect(page.getByRole('textbox')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
  ready = true;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(usd).toHaveValue('125.00');
  await expect(page.getByText('Development fixture', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'JPY amount', exact: true }).fill('2400');
  await expect(eur).toHaveValue('14.72');
  await page.getByRole('button', { name: 'Rate status', exact: true }).click();
  const detail = page.locator('[data-warning-code="EUR"]');
  await expect(page.locator('[data-warning-code="JPY"]')).toBeVisible();
  await expect(detail.locator('time')).toHaveCount(1);
  await expect(detail.getByText('Open Exchange Rates', { exact: false })).toHaveCount(0);
  await eur.focus();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('12.80');
  await eur.fill('12.');
  await expect(eur).toHaveValue('12.');
  await eur.fill('.');
  await expect(eur).toHaveValue('.');
  await expect(usd).toHaveValue('');
  await eur.fill('0');
  await expect(usd).toHaveValue('0.00');
});
