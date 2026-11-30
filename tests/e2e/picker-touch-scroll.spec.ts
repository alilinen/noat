import { expect, test } from '../fixtures/existing-device.ts';
import type { Page } from '@playwright/test';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test.use({ viewport: { width: 390, height: 699 }, hasTouch: true });
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ json: {
    schemaVersion: 1, catalog: pocketAssets, snapshot: fixtureSnapshot
  } }));
});

async function openWithKeyboard(page: Page, theme = 'pocket', ios = true) {
  await page.addInitScript(({ theme, ios }) => {
    localStorage.setItem('noat-demo-device', JSON.stringify({ theme }));
    Object.defineProperty(navigator, 'userAgent', { get: () => ios ? 'iPhone AppleWebKit Mobile Safari' : 'Desktop browser' });
    Object.defineProperty(navigator, 'platform', { get: () => ios ? 'iPhone' : 'Linux' });
  }, { theme, ios });
  await page.goto('/');
  await page.getByRole('button', { name: 'Add currency', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: 'Search currencies' })).toBeFocused();
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 369 });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await expect(page.getByRole('dialog', { name: 'Your currencies' })).not.toHaveClass(/morphing/);
}

// Exercise the touch-event safeguard without relying on desktop WebKit's native
// scroll routing. Only an iPhone report can verify the native keyboard regression.
async function touch(page: Page, type: string, y: number, options: { selector?: string; fingers?: number } = {}) {
  return page.evaluate(({ type, y, options }) => {
    const target = document.querySelector(options.selector ?? '.picker-results button')!;
    const points = Array.from({ length: options.fingers ?? 1 }, (_, identifier) => ({ identifier, clientX: 100 + identifier * 40, clientY: y }));
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, { touches: { value: type === 'touchend' ? [] : points }, changedTouches: { value: points } });
    target.dispatchEvent(event);
    return { prevented: event.defaultPrevented, scroll: document.querySelector('.picker-results')?.scrollTop ?? 0, pageY: scrollY };
  }, { type, y, options });
}

for (const theme of ['pocket', 'signal']) test(`${theme}: first keyboard-open swipe stays in the results`, async ({ page }) => {
  await openWithKeyboard(page, theme);
  expect((await touch(page, 'touchstart', 270)).prevented).toBe(false);
  const move = await touch(page, 'touchmove', 210);
  expect(move.prevented).toBe(true);
  expect(move.scroll).toBeGreaterThan(40);
  expect(move.pageY).toBe(0);
  await expect(page.getByRole('searchbox')).toBeFocused();
  await touch(page, 'touchend', 210);
  await expect.poll(() => page.locator('.picker-results').evaluate(el => el.scrollTop)).toBeGreaterThan(move.scroll);

  const row = page.locator('.picker-results button').first();
  const before = await row.getAttribute('aria-pressed');
  await row.dispatchEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  await expect(row).toHaveAttribute('aria-pressed', before!);

  // Both ends and a short filtered list must consume the swipe, not pass it out.
  await touch(page, 'touchstart', 210);
  await page.locator('.picker-results').evaluate(el => { el.scrollTop = 0; });
  expect((await touch(page, 'touchmove', 290)).prevented).toBe(true);
  expect(await page.locator('.picker-results').evaluate(el => el.scrollTop)).toBe(0);
  await touch(page, 'touchend', 290);
  await page.getByRole('searchbox').fill('USD');
  await touch(page, 'touchstart', 270);
  expect((await touch(page, 'touchmove', 180)).prevented).toBe(true);
  expect(await page.locator('.picker-results').evaluate(el => el.scrollTop)).toBe(0);
  await touch(page, 'touchend', 180);
  await touch(page, 'touchstart', 180);
  await touch(page, 'touchend', 180);
  const usd = page.locator('.picker-results button').first();
  const selected = await usd.getAttribute('aria-pressed');
  await usd.dispatchEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  await expect(usd).toHaveAttribute('aria-pressed', selected === 'true' ? 'false' : 'true');
  await page.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await touch(page, 'touchmove', 100, { selector: 'body' })).prevented).toBe(false);
  expect(await page.evaluate(() => document.body.style.position)).toBe('');
});

test('the guard preserves taps, pinch zoom, search selection and keyboard-free native scrolling', async ({ page }) => {
  await openWithKeyboard(page);
  expect((await touch(page, 'touchstart', 270)).prevented).toBe(false);
  expect((await touch(page, 'touchend', 270)).prevented).toBe(false);
  await touch(page, 'touchstart', 270, { fingers: 2 });
  expect((await touch(page, 'touchmove', 210, { fingers: 2 })).prevented).toBe(false);
  expect(await page.locator('.picker-results').evaluate(el => el.scrollTop)).toBe(0);
  await touch(page, 'touchend', 210);
  const search = { selector: 'input[type=search]' };
  await touch(page, 'touchstart', 120, search);
  expect((await touch(page, 'touchmove', 100, search)).prevented).toBe(false);
  await touch(page, 'touchend', 100, search);
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => 699 });
    window.visualViewport!.dispatchEvent(new Event('resize'));
  });
  await touch(page, 'touchstart', 270);
  expect((await touch(page, 'touchmove', 210)).prevented).toBe(false);
});

test('other browsers retain native touch handling', async ({ page }) => {
  await openWithKeyboard(page, 'pocket', false);
  await touch(page, 'touchstart', 270);
  expect((await touch(page, 'touchmove', 210)).prevented).toBe(false);
});

test('a reduced-motion swipe stops on release, and header swipes cannot move the page', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openWithKeyboard(page);
  await touch(page, 'touchstart', 270);
  const moved = await touch(page, 'touchmove', 210);
  await touch(page, 'touchend', 210);
  const positions = await page.locator('.picker-results').evaluate(async el => {
    const values: number[] = [];
    for (let i = 0; i < 10; i++) { await new Promise(requestAnimationFrame); values.push(el.scrollTop); }
    return values;
  });
  expect(positions.every(y => y === moved.scroll)).toBe(true);
  await touch(page, 'touchstart', 60, { selector: '.dialog-head' });
  expect((await touch(page, 'touchmove', 100, { selector: '.dialog-head' })).prevented).toBe(true);
});
