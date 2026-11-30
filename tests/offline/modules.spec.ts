import { expect, test } from '../fixtures/existing-device.ts';
import { type Page } from '@playwright/test';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

async function offlineModuleReady(page: Page) {
  return page.evaluate(async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('noat-module-indices-') && await (await caches.open(name)).match(`${location.origin}/__offline-module__/indices`)) return true;
    }
    return false;
  });
}

async function cachedPaths(page: Page) {
  return page.evaluate(async () => (await Promise.all((await caches.keys()).map(async name =>
    (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)))).flat());
}

test('a converter visit saves all converter panels without fetching or caching the unopened indices module', async ({ page, context, request }) => {
  // Inspect the server under test, which can be a container built on another OS.
  const worker = await request.get('/noat-modules-sw.js');
  expect(worker.ok()).toBe(true);
  const built = await worker.text();
  const modules = JSON.parse(built.match(/const modules = (.+);/)![1]) as { id: string; optional: string[] }[];
  const optional = modules.find(module => module.id === 'indices')!.optional;
  expect(optional.length).toBeGreaterThan(0);
  const requested = new Set<string>();
  context.on('request', request => requested.add(new URL(request.url()).pathname));
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: { ...fixtureSnapshot, dataKind: 'market' } }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
  const paths = await cachedPaths(page);
  expect(paths).toContain('/');
  expect(paths).not.toContain('/indices');
  expect(optional.some(path => paths.includes(path) || requested.has(path))).toBe(false);
  expect(paths.some(path => path.startsWith('/api/'))).toBe(false);
  expect(await offlineModuleReady(page)).toBe(false);
});

for (const theme of ['pocket', 'signal']) test(`${theme}: a direct indices visit saves its own shell and selected history for offline reload`, async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addInitScript(theme => {
    if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-demo-device', JSON.stringify({ theme }));
  }, theme);
  await page.goto('/indices?period=1M');
  await expect(page.getByRole('heading', { name: 'Currency strength', exact: true })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => offlineModuleReady(page), { timeout: 30_000 }).toBe(true);
  expect((await cachedPaths(page)).some(path => path.startsWith('/api/'))).toBe(false);
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Currency strength', exact: true })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Balance', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Gains & losses', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Range', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The range, and where it ended', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pulse', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'The rhythm of change', exact: true })).toBeVisible();
  const privateReads = await page.evaluate(async () => Promise.all(['/api/preferences', '/api/auth/session'].map(async path => {
    try { await fetch(path); return false; } catch { return true; }
  })));
  expect(privateReads.every(Boolean)).toBe(true);
});

test('client navigation saves indices and both modules reopen offline without losing the entered amount', async ({ page, context }) => {
  await page.route('**/api/rates/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: { ...fixtureSnapshot, dataKind: 'market' } }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('42');
  const documentStart = await page.evaluate(() => performance.timeOrigin);
  await page.getByRole('button', { name: 'Choose module, current: Converter', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Indices', exact: true }).click();
  await expect(page.locator('#indices-page')).toHaveAttribute('data-indices-history-ready', 'true');
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
  await expect.poll(() => offlineModuleReady(page), { timeout: 30_000 }).toBe(true);
  await page.getByRole('button', { name: 'Make Indices default', exact: true }).click();
  await page.getByRole('button', { name: 'Choose module, current: Indices', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Converter', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42');
  await page.unrouteAll();
  await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('52.50');
  await page.getByRole('button', { name: 'Choose module, current: Converter', exact: true }).click();
  const indices = page.getByRole('menuitem', { name: 'Indices', exact: true });
  await expect(indices).not.toHaveAttribute('aria-disabled', 'true');
  await indices.click();
  await expect(page.locator('#indices-page')).toHaveAttribute('data-indices-history-ready', 'true');
  await expect(page.locator('canvas')).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveURL(/\/indices$/);
  await expect(page.locator('#indices-page')).toHaveAttribute('data-indices-history-ready', 'true');
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Converter', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42');
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
  await page.getByRole('button', { name: 'Make Converter default', exact: true }).click();
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('52.50');
});
