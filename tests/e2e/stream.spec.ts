import { expect, test } from '../fixtures/existing-device.ts';
import { type WebSocketRoute } from '@playwright/test';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test('Pocket applies live revisions, keeps typed input and recovers a gap with a new socket snapshot', async ({ page }) => {
  await page.clock.install();
  const market = { ...fixtureSnapshot, dataKind: 'market', revision: 7 };
  const sockets: WebSocketRoute[] = [];
  let closed = false;
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: market }));
  await page.routeWebSocket('**/api/rates/stream', socket => {
    sockets.push(socket);
    socket.onClose(async () => { await socket.close(); closed = true; });
    const snapshot = sockets.length === 1 ? market : {
      ...market, revision: 12, quotes: { ...market.quotes, GBP: { ...market.quotes.GBP, usdRate: 0.5 } }
    };
    socket.send(JSON.stringify({ type: 'snapshot', snapshot }));
  });
  await page.goto('/');
  const input = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  const usd = page.getByRole('textbox', { name: 'USD amount', exact: true });
  await expect(usd).toHaveValue('125.00');
  await input.fill('20.');
  await expect(usd).toHaveValue('25.00');
  await expect.poll(() => sockets.length).toBe(1);
  const delta = { type: 'delta', schemaVersion: 1, previousRevision: 7, revision: 8, generatedAt: market.generatedAt,
    quotes: { GBP: { ...market.quotes.GBP, usdRate: 0.4 } } };
  sockets[0].send(JSON.stringify(delta));
  await expect(usd).toHaveValue('50.00');
  sockets[0].send(JSON.stringify({ ...delta, previousRevision: 9, revision: 10 }));
  await expect.poll(() => closed).toBe(true);
  await page.clock.fastForward(73_000);
  await expect(usd).toHaveValue('40.00', { timeout: 10_000 });
  await expect(input).toHaveValue('20.');
  expect(sockets).toHaveLength(2);
});
