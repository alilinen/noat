import { expect, test } from '../fixtures/existing-device.ts';

for (const theme of ['pocket', 'signal']) test(`indices ${theme}: all views, saved choices and adjustable selection`, async ({ page }) => {
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  await page.setViewportSize({ width: 1100, height: 900 });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/indices?period=3M');
  await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  await expect(page.locator('.hybrid-row')).toHaveCount(40);
  const plot = page.locator('#combined-chart');
  await plot.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('End');
  await expect(page.getByRole('table', { name: 'Selected period statistics' })).toBeVisible();
  const caption = await page.locator('.trend-selection-caption > span').innerText();
  const end = page.getByRole('button', { name: 'Resize selection end' });
  await end.focus(); await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.trend-selection-caption > span')).not.toHaveText(caption);
  const adjusted = await page.locator('.trend-selection-caption > span').innerText();
  for (const [view, heading] of [['Balance', 'Gains & losses'], ['Range', 'The range, and where it ended'], ['Pulse', 'The rhythm of change']]) {
    await page.getByRole('button', { name: view, exact: true }).click();
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
  }
  const cell = page.locator('.pulse-cell[aria-pressed="true"]'); await cell.focus();
  const old = await cell.getAttribute('aria-label'); await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.pulse-cell[aria-pressed="true"]')).not.toHaveAttribute('aria-label', old!);
  await page.getByRole('button', { name: 'Trend', exact: true }).click();
  await expect(page.locator('.trend-selection-caption > span')).toHaveText(adjusted);
  for (const code of ['JPY', 'CHF', 'AUD', 'CAD', 'SEK']) await page.getByRole('button', { name: new RegExp(`^Add ${code},`) }).click();
  await expect(page.getByText('8 / 8 selected')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add AED,/ })).toBeDisabled();
  await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  await expect(page.locator('.trend-selection-caption > span')).toHaveText(adjusted);
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.getByText('8 / 8 selected')).toBeVisible();
  await expect(page.getByRole('button', { name: '3M', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('mobile module button, search and theme preserve converter setup', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/indices');
  await expect(page.locator('.hybrid-row')).toHaveCount(40);
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await expect(page.getByRole('menu', { name: 'Noat modules' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: 'Noat modules' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Add currencies', exact: true }).click();
  await expect(page.getByRole('searchbox', { name: 'Find a currency' })).toBeFocused();
  await page.getByRole('searchbox', { name: 'Find a currency' }).fill('yen');
  await expect(page.locator('.hybrid-row')).toHaveCount(1);
  await page.getByRole('button', { name: /^Add JPY,/ }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Converter' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
  const base = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  await base.fill('37.25');
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Indices' }).click();
  await expect(page.getByText('4 / 8 selected')).toBeVisible();
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Converter' }).click();
  await expect(base).toHaveValue('37.25');
});

test('a slow period request never shows the previous period or replaces a newer choice', async ({ page }) => {
  await page.goto('/indices?period=1M');
  await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  let release!: () => void;
  const held = new Promise<void>(resolve => release = resolve);
  await page.route('**/api/indices/summary?period=3M', async route => {
    const response = await route.fetch();
    await held;
    await route.fulfill({ response }).catch(() => {});
  });
  try {
    await page.getByRole('button', { name: '3M', exact: true }).click();
    await expect(page.locator('.trend-chart-wrap')).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: 'Loading index history' })).toBeVisible();
    await page.getByRole('button', { name: '6M', exact: true }).click();
    await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
    release();
    await expect(page.getByRole('button', { name: '6M', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#combined-chart')).toHaveAttribute('aria-label', /over 6M/);
  } finally { release(); }
});

test('blocked device storage does not block online indices', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, get() { throw new Error('Storage blocked'); } });
  });
  await page.goto('/indices');
  await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  await expect(page.locator('.hybrid-row')).toHaveCount(40);
  await expect(page.getByText('Indices cannot be saved on this device.')).toBeVisible();
});
