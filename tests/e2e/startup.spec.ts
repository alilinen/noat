import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => release = resolve);
  return { promise, release };
}
const snapshot = (revision = 1, gbp = .8) => {
  const at = new Date().toISOString();
  return { ...fixtureSnapshot, dataKind: 'market', revision, generatedAt: at,
    quotes: Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code,
      quote.source === 'identity' ? quote : { ...quote, ...(code === 'GBP' ? { usdRate: gbp } : {}), observedAt: at, receivedAt: at }])) };
};

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) {
  test(`${theme} ${width}: first visit can type while rates and charts are still loading`, async ({ page }) => {
    await page.setViewportSize({ width, height: 650 });
    await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
    const rates = gate(), history = gate();
    await page.route('**/api/**', async route => { await history.promise; await route.fulfill({ status: 503, json: {} }); });
    await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
    await page.route('**/api/rates/bootstrap', async route => { await rates.promise; await route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot: snapshot() } }); });
    await page.goto('/');
    await expect(page.getByRole('status', { name: 'Loading Noat', exact: true })).toHaveCount(0);
    const amount = page.getByRole('textbox', { name: 'GBP amount', exact: true });
    await amount.fill('20');
    await expect(page.locator('.rate-update-notice')).toHaveText('Getting rates');
    rates.release();
    await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('25.00');
    await expect(amount).toHaveValue('20');
    await expect(amount).toBeFocused();
    await expect(page.locator('[data-rate-notification]')).toHaveText('Rates up to date');
    await expect(page.locator('main')).not.toHaveAttribute('inert');
    history.release();
  });
}

for (const theme of ['pocket', 'signal']) test(`${theme}: cached rates are usable before a slow refresh without losing input or scroll`, async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  let hold = false;
  const latest = gate();
  await page.route('**/api/rates/bootstrap', async route => {
    if (hold) await latest.promise;
    await route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot: snapshot(hold ? 2 : 1, hold ? .5 : .8) } });
  });
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await expect.poll(() => page.evaluate(async () => {
    const open = indexedDB.open('keyval-store');
    await new Promise<void>(resolve => open.onsuccess = () => resolve());
    const read = open.result.transaction('keyval').objectStore('keyval').get('noat-public-market-v1');
    await new Promise<void>(resolve => read.onsuccess = () => resolve());
    open.result.close(); return read.result?.snapshot?.revision;
  })).toBe(1);
  await page.addInitScript(() => {
    const request = window.fetch.bind(window);
    (window as any).__startupRefresh = [];
    window.fetch = (...args) => {
      if (String(args[0]).includes('/api/rates/bootstrap')) (window as any).__startupRefresh.push({
        usable: !document.querySelector('main')?.hasAttribute('inert'),
        amount: document.querySelector<HTMLInputElement>('#watchlist input[aria-label="USD amount"]')?.value
      });
      return request(...args);
    };
  });
  hold = true;
  await page.reload();
  const amount = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  await expect(amount).toBeEditable({ timeout: 1500 });
  await expect(page.locator('.rate-update-notice')).toHaveText('Saved rates · updating');
  await expect.poll(() => page.evaluate(() => (window as any).__startupRefresh)).toEqual([{ usable: true, amount: '125.00' }]);
  await amount.fill('42');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('52.50');
  await expect(page.getByRole('status', { name: 'Loading Noat', exact: true })).toHaveCount(0);
  await expect(page.locator('.rate-update-content')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: info.outputPath('saved-rates-updating.png') });
  await page.evaluate(() => window.scrollTo(0, 100));
  const scroll = await page.evaluate(() => scrollY);
  expect(scroll).toBeGreaterThan(0);
  latest.release();
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('84.00');
  await expect(amount).toHaveValue('42');
  expect(await page.evaluate(() => scrollY)).toBe(scroll);
  await expect(page.locator('[data-rate-notification]')).toHaveText('Rates up to date');
  await expect(page.locator('.rate-update-content')).toHaveCSS('opacity', '1');
  await page.screenshot({ path: info.outputPath('rates-recovered.png') });
});

test('failed or stalled initial data does not block input; reduced motion keeps the small loader still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const requests = gate();
  await page.route('**/api/**', async route => { await requests.promise; await route.fulfill({ status: 503, json: {} }); });
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  await page.goto('/');
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('21');
  await expect(page.locator('.rate-update-notice svg')).toHaveCSS('animation-name', 'none');
  requests.release();
  await expect(page.getByRole('button', { name: 'Retry', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('21');
  await expect(page.locator('[data-rate-notification]')).toHaveCount(0);
});
