import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('self-hosted setup remains local and offers no account or transfer services', async ({ page }) => {
  const setupRequests: string[] = [];
  page.on('request', request => {
    if (/\/api\/(account|preferences|auth)(?:[/?]|$)/.test(request.url())) setupRequests.push(request.url());
  });
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
  await page.goto('/?module=converter');
  const amount = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  await amount.fill('37');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await expect(page.getByRole('button', { name: 'Preferences', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Account|Transfer setup)$/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(amount).toHaveValue('37');
  await page.getByRole('button', { name: 'Base calculator', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await menu.click();
  await page.getByRole('button', { name: 'Reset this device…', exact: true }).click();
  const reset = page.getByRole('dialog', { name: 'Reset this device?', exact: true });
  await reset.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(amount).toHaveValue('37');
  await expect(menu).toBeFocused();
  await menu.click();
  await page.getByRole('button', { name: 'Reset this device…', exact: true }).click();
  await reset.getByRole('button', { name: 'Reset this device', exact: true }).click();
  await expect(page.getByRole('article', { name: 'Base currency USD', exact: true }).getByRole('textbox')).toHaveValue('1');
  expect(setupRequests).toEqual([]);
  for (const path of ['/api/account', '/api/preferences', '/api/auth/get-session']) {
    const response = await page.request.get(path);
    expect(response.status(), path).toBe(404);
  }
});
