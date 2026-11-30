import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
const market = { ...fixtureSnapshot, generatedAt: '2026-11-18T04:00:00.000Z', dataKind: 'market', revision: 10 };

test('built shell reopens offline with validated quotes, edits, provenance, and no private caches', async ({ page, context }) => {
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: market }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.getByRole('textbox', { name: 'JPY amount', exact: true }).fill('2400');
  await page.waitForTimeout(800);
  await page.unrouteAll();
  // Browser network emulation and the OS connectivity signal are separate in current Chrome.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }); });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('12.80');
  await expect(page.getByRole('textbox', { name: 'EUR amount', exact: true })).toHaveValue('14.72');
  expect(await page.evaluate(() => navigator.onLine)).toBe(false);
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  await expect(page.getByText('Some rates are over seven days old.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Rate status', exact: true }).click();
  const euro = page.locator('[data-warning-code="EUR"]');
  await expect(euro.getByText('Open Exchange Rates', { exact: false })).toHaveCount(0);
  await expect(euro.locator('time').first()).toHaveAttribute('datetime', '2026-11-09T12:00:00.000Z');
  await expect(page.getByText('Development fixture', { exact: true })).toHaveCount(0);
  const caches = await test.step('Read offline cache entries', () => page.evaluate(async () => {
    const keys = await window.caches.keys();
    return (await Promise.all(keys.map(async key => (await (await window.caches.open(key)).keys()).map(request => request.url)))).flat();
  }), { timeout: 5000 });
  expect(caches.some(url => /\/api\//.test(url))).toBe(false);
  const denied = await test.step('Reject private fetches offline', () => page.evaluate(async () => {
    return Promise.all(['/api/auth/session', '/api/account/preferences', '/account', '/auth/callback'].map(async path => {
      try { await fetch(path); return false; } catch { return true; }
    }));
  }), { timeout: 5000 });
  expect(denied.every(Boolean)).toBe(true);
  const privatePage = await test.step('Create offline tab', () => context.newPage(), { timeout: 5000 });
  for (const path of ['/account', '/auth/callback', '/api/account/preferences']) {
    await test.step(`Reject offline navigation to ${path}`, async () => {
      await expect(privatePage.goto(path, { timeout: 5000 })).rejects.toThrow(/net::ERR_INTERNET_DISCONNECTED/);
    }, { timeout: 5000 });
  }
  // Let the isolated context fixture dispose this tab. Explicit page.close() can
  // hang while Chromium is committing its internal offline error page.
});

test('an empty cache stays honest offline and offers retry', async ({ page, context }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: { error: 'Unavailable' } }));
  await page.goto('/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.unrouteAll();
  // Browser network emulation and the OS connectivity signal are separate in current Chrome.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }); });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('');
  await expect(page.getByText('Rates are unavailable.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible();
});

for (const state of ['denied', 'corrupt', 'future'] as const) {
  test(`${state} storage preserves a usable in-memory converter`, async ({ page }) => {
    if (state === 'denied') {
      await page.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Blocked', 'SecurityError'); } }); });
    } else {
      await page.addInitScript(async ({ state }) => {
        const request = indexedDB.open('keyval-store');
        request.onupgradeneeded = () => request.result.createObjectStore('keyval');
        await new Promise<void>((resolve, reject) => { request.onsuccess = () => resolve(); request.onerror = () => reject(request.error); });
        const tx = request.result.transaction('keyval', 'readwrite');
        tx.objectStore('keyval').put(state === 'future' ? { schemaVersion: 99 } : { broken: true }, 'noat-public-market-v1');
        await new Promise<void>(resolve => { tx.oncomplete = () => resolve(); });
        request.result.close();
      }, { state });
    }
    await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
    await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
    await page.route('**/api/rates/latest', route => route.fulfill({ json: market }));
    await page.goto('/');
    await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
    await expect(page.getByText('Saved rates could not be read.', { exact: false }).or(page.getByText('Rates cannot be saved', { exact: false }))).toBeVisible();
    await page.getByRole('textbox', { name: 'JPY amount', exact: true }).fill('2400');
    await expect(page.getByRole('textbox', { name: 'EUR amount', exact: true })).toHaveValue('14.72');
    if (state === 'future') {
      await page.waitForTimeout(800);
      const version = await page.evaluate(async () => {
        const request = indexedDB.open('keyval-store');
        await new Promise<void>(resolve => { request.onsuccess = () => resolve(); });
        const value = request.result.transaction('keyval').objectStore('keyval').get('noat-public-market-v1');
        await new Promise<void>(resolve => { value.onsuccess = () => resolve(); });
        request.result.close();
        return value.result.schemaVersion;
      });
      expect(version).toBe(99);
    }
  });
}

test('a delayed HTTP response cannot reverse a streamed revision or change a draft amount', async ({ page }) => {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', async route => { await wait; await route.fulfill({ json: market }); });
  await page.routeWebSocket('**/api/rates/stream', socket => {
    socket.send(JSON.stringify({ type: 'snapshot', snapshot: { ...market, revision: 20, quotes: { ...market.quotes, GBP: { ...market.quotes.GBP, usdRate: 0.5 } } } }));
  });
  await page.goto('/');
  const pound = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  const dollar = page.getByRole('textbox', { name: 'USD amount', exact: true });
  await expect(dollar).toHaveValue('200.00');
  await pound.fill('20.');
  release();
  await expect(dollar).toHaveValue('40.00');
  await page.waitForTimeout(800);
  await expect(dollar).toHaveValue('40.00');
  await expect(pound).toHaveValue('20.');
});

test('a new service worker takes control without discarding an incomplete edit or saved rates', async ({ page, context }) => {
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: market }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const pound = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  await pound.fill('20.');
  await page.evaluate(async () => {
    const changed = new Promise<void>(resolve => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }));
    await navigator.serviceWorker.register('/sw.js?update=offline-test');
    await changed;
  });
  await expect(pound).toHaveValue('20.');
  await page.waitForTimeout(800);
  await page.unrouteAll();
  // Browser network emulation and the OS connectivity signal are separate in current Chrome.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }); });
  await context.setOffline(true);
  await page.reload();
  await expect(pound).toHaveValue('20.');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('25.00');
});
