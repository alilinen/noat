import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test.use({ viewport: { width: 393, height: 600 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({
    json: { schemaVersion: 1, catalog: pocketAssets, snapshot: fixtureSnapshot },
    headers: { 'X-Noat-Transport': 'poll' }
  }));
});

test('keyboard viewport events do not dismiss the compact amount editor', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const badge = page.locator('.base-badge');
  await expect(badge).not.toHaveAttribute('inert', '');
  await expect(badge).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
  const scroll = await page.evaluate(() => scrollY);
  const bounds = (await badge.boundingBox())!;
  await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  const field = page.getByRole('textbox', { name: 'Compact base amount in British pound', exact: true });
  await expect(field).toBeFocused();
  await page.keyboard.insertText('1');
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => {
    window.scrollBy(0, -20);
    // Mobile keyboards resize/pan the visual viewport without a user scroll.
    window.visualViewport?.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('scroll'));
  });
  await expect(field).toBeFocused();
  await page.keyboard.insertText('23.45');
  await expect(field).toHaveValue('123.45');
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(scroll);
  await expect(page.locator('.compact-base')).not.toHaveAttribute('inert', '');
  await page.mouse.wheel(0, 100);
  await expect(page.locator('.compact-base')).toHaveAttribute('inert', '');
});

test('the first add tap focuses synchronously and the mobile morph never becomes a wide oval', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  const result = await page.evaluate(async () => {
    (document.querySelector('[aria-label="Add currency"]') as HTMLButtonElement).click();
    const focusedDuringClick = document.activeElement?.getAttribute('aria-label');
    const samples: { width: number; height: number; radius: number }[] = [];
    const dialog = document.querySelector('dialog')!;
    while (dialog.classList.contains('morphing')) {
      const surface = dialog.querySelector<HTMLElement>('.dialog-morph-surface')!;
      const rect = surface.getBoundingClientRect();
      samples.push({ width: rect.width, height: rect.height, radius: parseFloat(getComputedStyle(surface).borderTopLeftRadius) });
      await new Promise(requestAnimationFrame);
    }
    return { focusedDuringClick, samples };
  });
  expect(result.focusedDuringClick).toBe('Search currencies');
  expect(result.samples.length).toBeGreaterThan(3);
  for (const frame of result.samples) {
    expect(frame.width).toBeLessThanOrEqual(frame.height + 2);
    expect(frame.radius).toBeLessThanOrEqual(27);
  }
});

test('Pocket base choices keep a right gutter, removal toast stays on one line, and preferences use remove buttons', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  const choices = page.getByRole('list', { name: 'Selected base currencies' });
  const furthest = await choices.evaluate(list => Math.max(...Array.from(list.querySelectorAll('button')).map(button => {
    const text = document.createRange(); text.selectNodeContents(button);
    return Math.max(button.getBoundingClientRect().right, text.getBoundingClientRect().right);
  })));
  expect(393 - furthest).toBeGreaterThanOrEqual(14);
  const row = (await page.locator('#watchlist [data-code="USD"]').boundingBox())!;
  await page.mouse.move(row.x + row.width - 25, row.y + 25); await page.mouse.down();
  await page.mouse.move(row.x + 10, row.y + 25, { steps: 12 }); await page.mouse.up();
  const toast = page.locator('.undo-toast'); await expect(toast).toBeVisible();
  const lines = await toast.locator('span').evaluate(el => { const range = document.createRange(); range.selectNodeContents(el); return range.getClientRects().length; });
  expect(lines).toBe(1);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Reorder currencies', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  const preferences = page.getByRole('dialog', { name: 'Preferences' });
  await expect(preferences.getByRole('checkbox')).toHaveCount(0);
  await preferences.getByRole('button', { name: 'Remove CAD from base currencies' }).click();
  await expect(preferences.getByRole('button', { name: 'Add CAD to base currencies' })).toBeEnabled();
  await preferences.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(choices.getByRole('button')).toHaveCount(5);
});

for (const countdownStyle of ['rail', 'dots']) test(`normal weekend rates are static and healthy, but offline still warns (${countdownStyle})`, async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-29T12:00:00Z') });
  await page.addInitScript(countdownStyle => localStorage.setItem('noat-demo-device', JSON.stringify({ countdownStyle })), countdownStyle);
  const snapshot = { ...fixtureSnapshot, dataKind: 'market', generatedAt: '2026-11-27T21:00:00Z', quotes:
    Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code,
      quote.source === 'identity' ? quote : { ...quote, observedAt: '2026-11-27T21:00:00Z', receivedAt: '2026-11-27T21:01:00Z' }])) };
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot }, headers: { 'X-Noat-Transport': 'poll' } }));
  await page.goto('/');
  const indicator = page.locator('.refresh-countdown');
  await expect(indicator).toHaveAttribute('data-state', 'closed');
  await expect(indicator).toHaveAttribute('data-warning', 'false');
  await expect(indicator).toHaveAttribute('data-finishing', 'false');
  await expect(indicator).toHaveCSS('color', 'rgb(52, 85, 218)');
  await page.getByRole('button', { name: 'Rate status', exact: true }).click();
  await expect(page.locator('.rate-connection')).toHaveText('Weekend rates · markets closed');
  await page.evaluate(() => dispatchEvent(new Event('offline')));
  await expect(indicator).toHaveAttribute('data-state', 'offline');
  await expect(indicator).toHaveAttribute('data-warning', 'true');
});

test('mobile currency picker opens at the top and keeps search focus on each opening', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  for (let attempt = 0; attempt < 2; attempt++) {
    await page.getByRole('button', { name: 'Add currency', exact: true }).click();
    const picker = page.getByRole('dialog', { name: 'Your currencies', exact: true });
    await expect(picker).toBeVisible();
    await expect(picker.getByRole('searchbox', { name: 'Search currencies' })).toBeFocused();
    await expect.poll(async () => (await picker.boundingBox())!.y).toBeLessThanOrEqual(24);
    await picker.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(picker).toHaveCount(0);
  }
});

for (const theme of ['pocket', 'signal']) test(`${theme}: the keyboard-sized picker scrolls its results without moving the page behind it`, async ({ page }) => {
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  await page.goto('/');
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => window.scrollTo(0, 120));
  const pagePosition = await page.evaluate(() => scrollY);
  const add = page.getByRole('button', { name: 'Add currency', exact: true });
  await add.click();
  const picker = page.getByRole('dialog', { name: 'Your currencies', exact: true });
  await expect(picker).not.toHaveClass(/morphing/);
  await page.evaluate(() => {
    // A software keyboard reduces only the visual viewport on iOS.
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 300 });
    window.visualViewport?.dispatchEvent(new Event('resize'));
  });
  const results = picker.locator('.picker-results');
  await expect.poll(async () => (await results.boundingBox())!.height).toBeLessThan(200);
  const background = await page.locator('#watchlist').boundingBox();
  async function expectBackgroundStill() {
    const positions = await page.locator('#watchlist').evaluate(async el => {
      const positions: number[] = [];
      for (let frame = 0; frame < 12; frame++) {
        await new Promise(requestAnimationFrame);
        positions.push(el.getBoundingClientRect().top);
      }
      return positions;
    });
    expect(positions.every(y => Math.abs(y - background!.y) < 1)).toBe(true);
  }
  const bounds = (await results.boundingBox())!;
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => results.evaluate(el => el.scrollTop)).toBeGreaterThan(30);
  await expect(picker.getByRole('searchbox')).toBeFocused();
  // The backdrop and the ends of the list must not pass the gesture to the page.
  await page.mouse.move(4, 150);
  await page.mouse.wheel(0, 180);
  await expectBackgroundStill();
  await results.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, 180);
  await expectBackgroundStill();
  await results.evaluate(el => { el.scrollTop = 0; });
  await page.mouse.wheel(0, -180);
  await expectBackgroundStill();
  // A filtered list may no longer overflow, but must still contain the gesture.
  await picker.getByRole('searchbox').fill('USD');
  await page.mouse.wheel(0, 180);
  await expectBackgroundStill();
  await picker.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(pagePosition);
  await expect(add).toBeFocused();
  await page.mouse.move(200, 400);
  await page.mouse.wheel(0, 100);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(pagePosition);
});

test('iOS has an explicit PNG home-screen icon', async ({ page }) => {
  await page.goto('/');
  const icon = page.locator('link[rel="apple-touch-icon"]');
  await expect(icon).toHaveCount(1);
  const path = await icon.getAttribute('href');
  expect(path).toMatch(/\.png(?:\?|$)/);
  const response = await page.request.get(path!);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('image/png');
});
