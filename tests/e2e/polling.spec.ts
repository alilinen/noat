import { test, expect } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('minute HTTP delivery keeps the entered amount while applying the next saved snapshot', async ({ page }) => {
  await page.clock.install();
  let requests = 0;
  await page.route('**/api/rates/bootstrap', route => {
    requests++;
    return route.fulfill({ headers: { 'X-Noat-Transport': 'poll' }, json: {
      schemaVersion: 1, catalog: pocketAssets, snapshot: { ...fixtureSnapshot, dataKind: 'market', revision: requests,
        quotes: { ...fixtureSnapshot.quotes, GBP: { ...fixtureSnapshot.quotes.GBP, usdRate: requests === 1 ? .8 : .5 } } }
    } });
  });
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await page.clock.runFor(8500);
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('20.');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('25.00');
  await page.clock.fastForward(60_000);
  await expect.poll(() => requests).toBe(2);
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('40.00');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('20.');
  expect(requests).toBe(2);
});
