import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets, type Asset } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('fixed crosses have no warning; market crosses show the old anchor age', async ({ page }) => {
  const pegs: Asset[] = ['GIP', 'XOF', 'XAF'].map(code => ({ code, name: code, symbol: code,
    type: 'fiat', precision: 2, sources: ['official-peg'], history: { intraday: false, reference: true } }));
  const { EUR: _unused, ...quotes } = fixtureSnapshot.quotes;
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: [...pocketAssets, ...pegs] } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: { ...fixtureSnapshot, quotes } }));
  await page.goto('/');
  await page.getByText('Updates connected', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Add currency', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Your currencies' });
  for (const code of ['GIP', 'XOF', 'XAF']) await picker.getByRole('button', { name: code + ' ' + code, exact: true }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  const gip = page.locator('article[data-code="GIP"]');
  await expect(gip.getByRole('textbox')).toHaveValue('100.00');
  await expect(gip.locator('.rate-dot')).toHaveCount(0);
  await gip.getByRole('textbox').click();
  await gip.getByRole('textbox').fill('80');
  const usd = page.locator('article[data-code="USD"]');
  await expect(usd.getByRole('textbox')).toHaveValue('100.00');
  await page.getByRole('button', { name: 'Rate status', exact: true }).click();
  await expect(usd).not.toContainText('Open Exchange Rates');
  await expect(page.locator('[data-warning-code="GBP"] time[datetime="2026-11-09T12:00:00.000Z"]')).toBeVisible();
  await page.getByRole('textbox', { name: 'XOF amount' }).fill('7');
  const xaf = page.locator('article[data-code="XAF"]');
  await expect(xaf.getByRole('textbox')).toHaveValue('7.00');
  await expect(xaf.locator('.rate-dot')).toHaveCount(0);
});
