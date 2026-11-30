import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: { ...fixtureSnapshot, dataKind: 'market' } }));
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
});

test('the converter is usable before history settles and the complete offline cache installs afterwards', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/rates/packs?*', async route => {
    await held;
    await route.fulfill({ status: 503, json: { error: 'Unavailable' } });
  });
  await page.goto('/');
  await expect(page.locator('#watchlist input[data-amount="USD"]')).toHaveValue('125.00');
  await expect(page.getByRole('status', { name: 'Loading Noat', exact: true })).toHaveCount(0);
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('20');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('25.00');
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  release();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true);
});

for (const theme of ['pocket', 'signal']) test(`${theme}: unopened panels and both font families remain available after offline reload`, async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.addInitScript(theme => {
    if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-device', JSON.stringify({ v: 2,
      preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR'] },
      device: { theme, bases: ['GBP', 'USD'], amounts: { GBP: '100', USD: '100' } }
    }));
  }, theme);
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true);
  // No secondary panel has been opened online. Its executable code must come
  // from the offline precache, not the JS module or HTTP cache of a prior visit.
  await expect.poll(() => page.evaluate(async () => {
    const request = indexedDB.open('keyval-store');
    await new Promise<void>(resolve => { request.onsuccess = () => resolve(); });
    const read = request.result.transaction('keyval').objectStore('keyval').get('noat-public-market-v1');
    await new Promise<void>(resolve => { read.onsuccess = () => resolve(); });
    request.result.close();
    return !!read.result;
  })).toBe(true);
  await page.unrouteAll();
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-design', theme);
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await page.getByRole('button', { name: 'Base calculator', exact: true }).click();
  const calculation = page.getByRole('textbox', { name: 'Calculation', exact: true });
  await expect(calculation).toBeFocused();
  await calculation.fill('20-15*2/3');
  await calculation.press('Enter');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('10');
  await page.getByRole('button', { name: 'Add currency', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Your currencies', exact: true })).toBeVisible();
  await page.getByRole('dialog').press('Escape');
  for (const [item, title] of [['Preferences', 'Preferences'], ['About', 'About Noat']]) {
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('button', { name: item, exact: true }).click();
    const dialog = page.getByRole('dialog', { name: title, exact: true });
    await expect(dialog).toBeVisible();
    if (item === 'About') {
      await dialog.getByRole('button', { name: /^Data sources/ }).click();
      const sources = page.getByRole('dialog', { name: 'Data sources', exact: true });
      await expect(sources.getByRole('link', { name: 'Frankfurter', exact: true })).toBeVisible();
      await expect(sources.getByRole('link', { name: 'European Central Bank (ECB)', exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Back to About', exact: true }).click();
      await expect(dialog.getByRole('button', { name: /^Data sources/ })).toBeFocused();
    }
    await dialog.press('Escape');
  }
  expect(await page.evaluate(async () => {
    for (const family of ['DM Sans', 'IBM Plex Mono']) {
      if (!(await document.fonts.load(`400 16px "${family}"`)).length) return false;
    }
    return true;
  })).toBe(true);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await page.getByRole('link', { name: /^Privacy policy/ }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page.getByRole('heading', { name: 'Privacy policy', exact: true })).toBeVisible();
  // The policy is a full static document, including on a first offline opening.
  expect(await page.locator('script[src], script[type="module"]').count()).toBe(0);
  await page.getByRole('link', { name: 'Back to app' }).click();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('10');
});
