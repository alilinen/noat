import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('poll-only delivery avoids a socket, pauses while hidden, and refreshes on return without losing input', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(() => {
    (window as any).__hidden = false;
    Object.defineProperty(document, 'hidden', { get: () => (window as any).__hidden });
  });
  let reads = 0, sockets = 0;
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => {
    reads++;
    return route.fulfill({ headers: { 'X-Noat-Transport': 'poll' }, json: { schemaVersion: 1, catalog: pocketAssets,
      snapshot: { ...fixtureSnapshot, dataKind: 'market', revision: reads,
        quotes: { ...fixtureSnapshot.quotes, GBP: { ...fixtureSnapshot.quotes.GBP, usdRate: reads === 1 ? .8 : .5 } } } } });
  });
  await page.routeWebSocket('**/api/rates/stream', socket => { sockets++; socket.close(); });
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('20.');
  await page.evaluate(() => { (window as any).__hidden = true; document.dispatchEvent(new Event('visibilitychange')); });
  await page.clock.fastForward(180_000);
  expect(reads).toBe(1); expect(sockets).toBe(0);
  await page.evaluate(() => { (window as any).__hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('40.00');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('20.');
  expect(reads).toBe(2); expect(sockets).toBe(0);
});

test('an unavailable bootstrap does not multiply requests to legacy endpoints', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/**', route => {
    requests.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 503, json: {} });
  });
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  expect(requests.filter(path => path === '/api/rates/bootstrap')).toHaveLength(1);
  expect(requests.filter(path => ['/api/catalog', '/api/rates/latest'].includes(path))).toEqual([]);
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('42');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42');
});

test('a server fallback remains usable without claiming that rates were freshly confirmed', async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ headers: { 'X-Noat-Transport': 'poll', 'X-Noat-Stale': 'true' },
    json: { schemaVersion: 1, catalog: pocketAssets, snapshot: { ...fixtureSnapshot, dataKind: 'market' } } }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await expect(page.locator('.refresh-countdown')).toHaveAttribute('data-state', 'retrying');
  await expect(page.locator('[data-rate-notification]')).toHaveCount(0);
});
