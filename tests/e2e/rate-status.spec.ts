import { test, expect } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

for (const theme of ['pocket', 'signal']) for (const countdownStyle of ['dots', 'rail']) {
  test(`${theme} ${countdownStyle}: one indicator exposes reconnecting, saved ages and recovery`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.clock.install({ time: new Date('2026-11-27T12:00:00Z') });
    await page.addInitScript(settings => localStorage.setItem('noat-demo-device', JSON.stringify(settings)), { theme, countdownStyle });
    const fresh = (at: string, revision: number) => ({ ...fixtureSnapshot, dataKind: 'market', revision, generatedAt: at,
      quotes: Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code,
        quote.source === 'identity' ? quote : { ...quote, observedAt: at, receivedAt: at }])) });
    let available = true, snapshot = fresh('2026-11-27T12:00:00.000Z', 10);
    await page.route('**/api/**', route => new URL(route.request().url()).pathname === '/api/rates/bootstrap' && available
      ? route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot } })
      : route.fulfill({ status: 503, json: {} }));
    await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
    await page.goto('/');
    const indicator = page.locator('.refresh-countdown');
    const trigger = page.getByRole('button', { name: 'Rate status', exact: true });
    const popup = page.locator('#rate-status');
    await expect(indicator).toHaveAttribute('data-state', 'counting');
    await expect(indicator).toHaveAttribute('data-warning', 'false');
    await expect(trigger).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Rate warnings', exact: true })).toHaveCount(0);
    await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('42');
    available = false;
    await page.clock.fastForward(61_000);
    await expect(indicator).toHaveAttribute('data-state', 'retrying');
    await expect(indicator).toHaveAttribute('data-warning', 'true');
    if (countdownStyle === 'rail') await expect(page.locator('.rail-fill')).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(popup).toBeVisible();
    await expect(popup.getByRole('heading', { name: 'Rate status', exact: true })).toBeVisible();
    await expect(popup.locator('.rate-connection')).toHaveText('Reconnecting');
    await expect(popup.locator('[data-warning-code]').first()).toHaveAttribute('data-warning-code', 'GBP');
    await expect(popup.locator('[data-warning-code="USD"] time')).toHaveText('1min');
    await expect(popup).not.toContainText('One-minute updates');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath('reconnecting.png') });
    await page.evaluate(() => dispatchEvent(new Event('offline')));
    await expect(popup.locator('.rate-connection')).toHaveText('Offline · saved rates');
    await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('52.50');
    available = true;
    snapshot = fresh(new Date(await page.evaluate(() => Date.now())).toISOString(), 11);
    await page.evaluate(() => dispatchEvent(new Event('online')));
    await expect(indicator).toHaveAttribute('data-warning', 'false');
    await expect(popup.locator('[data-warning-code]')).toHaveCount(0);
    await expect(popup.locator('.rate-connection')).toContainText('Next update');
    await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42');
    await page.keyboard.press('Escape');
    await expect(popup).not.toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await trigger.click();
    await page.getByRole('textbox', { name: 'GBP amount', exact: true }).click();
    await expect(popup).not.toBeVisible();
  });
}
