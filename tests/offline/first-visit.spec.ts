import { expect, test } from '@playwright/test';
import { firstVisitCatalog as catalog, firstVisitSnapshot } from '../fixtures/first-visit.ts';

test('a personalised first visit keeps its setup and usable rates on an offline reload', async ({ page, context }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({
    json: { schemaVersion: 1, catalog, snapshot: { ...firstVisitSnapshot, dataKind: 'market' } },
    headers: { 'X-Noat-Currency': 'GBP', 'X-Noat-Transport': 'poll' }
  }));
  await page.goto('/');
  const amount = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  await expect(amount).toHaveValue('1');
  await amount.fill('20');
  await expect(page.getByRole('textbox', { name: 'CNY amount', exact: true })).toHaveValue('180.00');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true);
  await expect.poll(() => page.evaluate(async () => {
    const open = indexedDB.open('keyval-store');
    await new Promise<void>(resolve => open.onsuccess = () => resolve());
    const read = open.result.transaction('keyval').objectStore('keyval').get('noat-public-market-v1');
    await new Promise<void>(resolve => read.onsuccess = () => resolve());
    open.result.close(); return !!read.result;
  })).toBe(true);
  await page.unrouteAll();
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await context.setOffline(true);
  await page.reload();
  await expect(amount).toHaveValue('20');
  await expect(page.getByRole('textbox', { name: 'CNY amount', exact: true })).toHaveValue('180.00');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('noat-device')!).device.bases)).toEqual(['GBP', 'USD', 'EUR']);
});
