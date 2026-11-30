import { test, expect } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

for (const theme of ['pocket', 'signal']) test(`${theme}: full stream capacity falls back seamlessly, preserves input, and recovers through offline and streaming`, async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-27T12:00:00Z') });
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  let available = true, allowStream = false, reads = 0, attempts = 0;
  let snapshot = { ...fixtureSnapshot, dataKind: 'market', revision: 10, generatedAt: '2026-11-27T12:00:00.000Z' };
  const pound = fixtureSnapshot.quotes.GBP;
  if (pound.source === 'identity') throw new Error('A market GBP fixture is required');
  await page.route('**/api/**', route => {
    if (new URL(route.request().url()).pathname === '/api/rates/bootstrap') {
      reads++;
      if (available) return route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot } });
    }
    return route.fulfill({ status: 503, json: {} });
  });
  await page.routeWebSocket('**/api/rates/stream', socket => {
    attempts++;
    if (!allowStream) socket.close({ code: 1013, reason: 'Capacity' });
    else socket.send(JSON.stringify({ type: 'snapshot', snapshot }));
  });
  await page.goto('/');
  const countdown = page.locator('.refresh-countdown');
  const base = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  const usd = page.getByRole('textbox', { name: 'USD amount', exact: true });
  await expect(usd).toHaveValue('125.00');
  await expect(page.locator('body')).toHaveAttribute('data-design', theme);
  await expect(countdown).toHaveAttribute('data-state', 'counting');
  await expect(countdown).toHaveAttribute('data-finishing', 'false');
  await page.clock.runFor(8500);
  await base.fill('20.');
  const at = await page.evaluate(() => Date.now());
  snapshot = { ...snapshot, revision: 11, generatedAt: new Date(at + 60_000).toISOString(),
    quotes: { ...snapshot.quotes, GBP: { ...pound, usdRate: .5 } } };
  await page.clock.fastForward(60_000);
  await expect(usd).toHaveValue('40.00');
  await expect(base).toHaveValue('20.');
  await expect(countdown).toHaveAttribute('data-state', 'counting');
  await expect(countdown).toHaveAttribute('data-finishing', 'true');
  expect(reads).toBe(2);
  expect(attempts).toBeLessThanOrEqual(2);
  await page.clock.fastForward(60_000);
  await expect.poll(() => reads).toBe(3);
  await expect(countdown).toHaveAttribute('data-finishing', 'false');
  available = false;
  await page.clock.fastForward(60_000);
  await expect(countdown).toHaveAttribute('data-state', 'retrying');
  await expect(usd).toHaveValue('40.00');
  await page.evaluate(() => window.dispatchEvent(new Event('offline')));
  await expect(countdown).toHaveAttribute('data-state', 'offline');
  const offlineReads = reads;
  await page.clock.fastForward(60_000);
  expect(reads).toBe(offlineReads);
  await base.fill('10');
  await expect(usd).toHaveValue('20.00');
  available = allowStream = true;
  snapshot = { ...snapshot, revision: 12, generatedAt: new Date(await page.evaluate(() => Date.now())).toISOString(),
    quotes: { ...snapshot.quotes, GBP: { ...pound, usdRate: .4 } } };
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(usd).toHaveValue('25.00');
  await expect(base).toHaveValue('10');
  await expect(countdown).toHaveAttribute('data-state', 'counting');
  const connectedReads = reads;
  await page.clock.fastForward(60_000);
  expect(reads).toBe(connectedReads);
});
