import { expect, test } from '../fixtures/existing-device.ts';
import { type Page } from '@playwright/test';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
});
async function drag(page: Page, code: string, dx: number, release = true) {
  await expect(page.locator('.startup-screen')).toHaveCount(0);
  const box = (await page.locator(`[data-code="${code}"][data-swipe]`).first().boundingBox())!;
  const x = dx < 0 ? box.x + box.width - 35 : box.x + 35;
  const y = box.y + 20;
  await page.mouse.move(x, y); await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 8 });
  if (release) await page.mouse.up();
}

test('a held removal exposes its tray and waits for release; undo restores original order', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Updates connected', {exact: true}).waitFor();
  await drag(page, 'USD', -130, false);
  await expect(page.locator('[data-code="USD"] .remove-tray')).toBeVisible();
  await expect(page.locator('#watchlist article')).toHaveCount(5);
  await page.mouse.up();
  await expect(page.locator('#watchlist article')).toHaveCount(4);
  await page.getByRole('button', { name: 'Undo removal' }).click();
  await expect(page.locator('#watchlist article')).toHaveCount(5);
  await expect(page.locator('#watchlist article').first()).toHaveAttribute('data-code', 'USD');
  await expect(page.getByRole('list', { name: 'Selected base currencies' }).getByRole('button')).toHaveCount(5);
});

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`base turns wrap and swipe options move real focus (${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
    await drag(page, 'GBP', -140);
    await expect(page.locator('.base-card')).toHaveAttribute('data-code', 'USD');
    await drag(page, 'USD', 140);
    await expect(page.locator('.base-card')).toHaveAttribute('data-code', 'GBP');
    await drag(page, 'GBP', 140);
    await expect(page.locator('.base-card')).toHaveAttribute('data-code', 'CAD');
    await drag(page, 'CAD', -140);
    await expect(page.locator('.base-card')).toHaveAttribute('data-code', 'GBP');
    await drag(page, 'EUR', 130);
    await expect(page.getByRole('button', { name: 'Make EUR the base' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Options for EUR', exact: true })).toBeFocused();
  });
}

for (const theme of ['pocket', 'signal']) for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  for (const width of [1200, 390]) test(`compact editor really focuses, selects and escapes (${theme}, ${width}, ${reducedMotion})`, async ({ page }) => {
    await page.setViewportSize({ width, height: 420 });
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
    await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
    await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('12345.67');
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const badge = page.locator('.base-badge');
    await expect(badge).toHaveAttribute('aria-label', 'Edit base amount, GBP 12345.67');
    await expect(badge).not.toHaveAttribute('inert', '');
    await expect(badge).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, 0)');
    const clickBadge = async () => { const rect = (await badge.boundingBox())!; await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2); };
    await clickBadge();
    const field = page.getByRole('textbox', { name: 'Compact base amount in British pound', exact: true });
    await expect(field).toBeFocused();
    await expect(page.locator('.header-end')).toHaveAttribute('inert', '');
    await page.locator('.header-end button').first().evaluate((el: HTMLButtonElement) => el.focus());
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, 8]);
    const top = await page.locator('.app-header').boundingBox();
    const box = (await field.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(top!.y); expect(box.y + box.height).toBeLessThanOrEqual(top!.y + top!.height);
    await page.keyboard.insertText('9.5');
    await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('9.5');
    await page.keyboard.press('Tab');
    const previous = page.getByRole('button', { name: 'Previous compact base', exact: true });
    await expect(previous).toBeFocused(); await expect(previous).toHaveCSS('outline-width', '2px');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    await expect(page.locator('.base-card')).toHaveAttribute('data-code', 'USD');
    await expect(page.getByRole('textbox', {name:'Compact base amount in US dollar',exact:true})).toHaveValue('100');
    await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Enter');
    await expect(field).toHaveValue('9.5');
    await page.keyboard.press('Escape'); await expect(badge).toBeFocused();
    await clickBadge(); await expect(field).toBeFocused();
    await page.mouse.wheel(0, 200);
    await expect(page.locator('.compact-base')).toHaveAttribute('inert', '');
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(badge).toHaveAttribute('inert', '');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('short, reversed and cancelled drags settle without an action or a stray options click', async ({ page }) => {
  await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
  const row = page.locator('#watchlist article').first();
  await drag(page, 'USD', -30);
  await expect(row).not.toHaveClass(/sliding/); await expect(row).not.toHaveClass(/options-open/);
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width - 25, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 20, box.y + 20, { steps: 6 });
  await page.mouse.move(box.x + box.width - 25, box.y + 20, { steps: 6 }); await page.mouse.up();
  await expect(row).not.toHaveClass(/sliding/); await expect(row).not.toHaveClass(/options-open/);
  await drag(page, 'USD', -140, false);
  await row.dispatchEvent('pointercancel', { pointerId: 1 }); await page.mouse.up();
  await expect(row).not.toHaveClass(/sliding/); await expect(page.locator('#watchlist article')).toHaveCount(5);
});

test('one wheel gesture removes one row across a momentum tail, normalizes units and preserves vertical/pinch scrolling', async ({ page }) => {
  await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
  const first = page.locator('#watchlist article').first();
  const untouched = await first.evaluate(el => [
    el.dispatchEvent(new WheelEvent('wheel', { deltaX: 100, deltaY: 200, bubbles: true, cancelable: true })),
    el.dispatchEvent(new WheelEvent('wheel', { deltaX: 100, ctrlKey: true, bubbles: true, cancelable: true }))
  ]);
  expect(untouched).toEqual([true, true]);
  await first.dispatchEvent('wheel', { deltaX: 160, deltaY: 0, bubbles: true, cancelable: true });
  await expect(page.locator('#watchlist article')).toHaveCount(4);
  for (let i = 0; i < 14; i++) {
    await first.dispatchEvent('wheel', { deltaX: 2, deltaY: 0, bubbles: true, cancelable: true });
    await page.waitForTimeout(30);
  }
  await expect(page.locator('#watchlist article')).toHaveCount(4);
  // Measure the quiet gap in the renderer, where the momentum guard runs.
  // A runner-side delay can finish while a busy/background page is still behind.
  await first.evaluate(() => new Promise<void>(resolve => setTimeout(resolve, 300)));
  await first.dispatchEvent('wheel', { deltaX: 10, deltaMode: 1, bubbles: true, cancelable: true });
  await expect(page.locator('#watchlist article')).toHaveCount(3);
});

test('matching-base rows are remove-only and Undo expires at ten seconds', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Use US dollar as base' }).click();
  const row = page.locator('#watchlist article').first();
  await expect(row).toHaveAttribute('data-swipe', 'remove-only');
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20); await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 20, { steps: 6 }); await page.mouse.up();
  await expect(row.locator('.options-tray')).toHaveCount(0);
  await page.clock.install({ time: new Date('2026-11-18T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-11-18T00:00:01Z'));
  const nextBox = (await row.boundingBox())!;
  await page.mouse.move(nextBox.x + nextBox.width - 25, nextBox.y + 20); await page.mouse.down();
  await page.mouse.move(nextBox.x + 15, nextBox.y + 20, { steps: 6 }); await page.mouse.up();
  await expect(page.locator('#watchlist article')).toHaveCount(4);
  const undo = page.getByRole('button', { name: 'Undo removal' });
  await page.clock.fastForward(9999); await expect(undo).toBeVisible();
  await page.clock.fastForward(1); await expect(undo).toHaveCount(0);
  await expect(page.locator('.base-card')).toHaveAttribute('data-code', 'USD');
});

test('native touch swipes remove after release while vertical touch pans keep the row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const box = (await page.locator('#watchlist article').first().boundingBox())!;
  const x = box.x + box.width - 20, y = box.y + 24;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 120, y }] });
  await expect(page.locator('#watchlist article')).toHaveCount(5);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('#watchlist article')).toHaveCount(4);
  const next = (await page.locator('#watchlist article').first().boundingBox())!;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: next.x + 30, y: next.y + 80 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: next.x + 30, y: next.y + 20 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('#watchlist article')).toHaveCount(4);
  await cdp.detach();
});

test('short lists retain the full-card amount and never enable the compact badge', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto('/'); await page.getByText('Updates connected', { exact: true }).waitFor();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator('.base-badge')).toHaveAttribute('inert', '');
  await expect(page.locator('.base-paper .amount-field')).toHaveCSS('opacity', '1');
});
