import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('release settings drafts discard together and matching rows become editable after a base change', async ({ page }) => {
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
  await page.goto('/');
  await page.getByText('Updates connected', { exact: true }).waitFor();
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const settings = async () => { await menu.click(); await page.getByRole('button', { name: 'Preferences', exact: true }).click(); };
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('42.50');
  const order = await page.locator('#watchlist article').evaluateAll(rows => rows.map(row => row.getAttribute('data-code')));
  const saved = await page.evaluate(() => localStorage.getItem('noat-device'));
  for (const dismissal of ['Cancel', 'Close', 'Escape']) {
    await settings();
    const dialog = page.getByRole('dialog', { name: 'Preferences', exact: true });
    await expect(dialog.getByRole('group', { name: 'Appearance', exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Remove CAD from base currencies' }).click();
    await dialog.getByRole('textbox', { name: 'Starting amount for GBP' }).fill('777');
    await dialog.locator('.order-settings summary').click();
    await dialog.getByRole('button', { name: 'Reorder USD', exact: true }).press('ArrowDown');
    if (dismissal === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: dismissal === 'Close' ? 'Close Preferences' : dismissal, exact: true }).click();
    await expect(menu).toBeFocused();
    expect(await page.evaluate(() => localStorage.getItem('noat-device'))).toBe(saved);
    await expect(page.locator('body')).toHaveAttribute('data-design', 'pocket');
    await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42.50');
    expect(await page.locator('#watchlist article').evaluateAll(rows => rows.map(row => row.getAttribute('data-code')))).toEqual(order);
  }
  await page.getByRole('button', { name: 'Use US dollar as base' }).click();
  await expect(page.getByRole('article', { name: 'US dollar', exact: true }).getByRole('textbox')).toHaveCount(0);
  await page.getByRole('button', { name: 'Use British pound as base' }).click();
  await expect(page.getByRole('article', { name: 'US dollar', exact: true }).getByRole('textbox')).toBeEditable();
  const calculator = (await page.getByRole('button', { name: 'Base calculator', exact: true }).boundingBox())!;
  const menuBox = (await menu.boundingBox())!;
  expect(calculator.x + calculator.width).toBeLessThanOrEqual(menuBox.x);
  await menu.click();
  for (const name of ['Preferences', 'About']) await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await page.keyboard.press('Escape'); await expect(menu).toBeFocused();
});
