import { expect, test } from '../fixtures/existing-device.ts';
import { type Page } from '@playwright/test';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import seed from '../../src/lib/server/indices/seed.json' with { type: 'json' };
import { summarize } from '../../src/lib/server/indices/store.ts';
import { indexPeriodStart } from '../../src/lib/domain/indices.ts';

// Header journeys must not exhaust the shared API guard when the full UI suite runs.
const dataset = { fetchedAt: seed.fetchedAt, series: seed.series.map(series => ({ ...series,
  points: series.values.map((value, i): [string, number] => [seed.dates[i], value]) })) };
const summary = summarize(dataset, '1M');
const from = indexPeriodStart(summary.latestDate, '1M');

test.beforeEach(async ({ page }) => {
  await page.route('**/api/rates/**', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot: fixtureSnapshot } }));
  await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  await page.route('**/api/indices/summary?*', route => route.fulfill({ json: summary }));
  await page.route('**/api/indices/history?*', route => {
    const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
    return route.fulfill({ json: { schemaVersion: 1, source: 'ECB', base: summary.base, fetchedAt: summary.fetchedAt,
      latestDate: summary.latestDate, period: '1M', series: dataset.series.filter(series => codes.includes(series.code))
        .map(series => ({ code: series.code, points: series.points.filter(point => point[0] >= from) })) } });
  });
});

for (const path of ['/', '/indices']) test(`${path}: caret follows every dismissal and appearance switches directly in the header`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const trigger = page.getByRole('button', { name: /^Choose module/ });
  const caret = page.locator('.module-chevron .icon');
  await trigger.click();
  await expect(caret).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)');
  await page.keyboard.press('Escape');
  await expect(caret).toHaveCSS('transform', 'none');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(caret).toHaveCSS('transform', 'none');
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Switch to Pocket appearance' })).toBeVisible();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Preferences' }).getByRole('group', { name: 'Appearance' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await trigger.click();
  await expect(caret).toHaveCSS('transition-duration', '0s');
  await expect(caret).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Switch to Pocket appearance' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-design', 'pocket');
});

test('default choice opens the chosen module without starting converter requests, while explicit navigation retains the amount', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('42.50');
  await expect(page.getByRole('button', { name: 'Make Converter default', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Indices', exact: true }).click();
  await page.getByRole('button', { name: 'Make Indices default', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Make Indices default', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Switch to Signal appearance' })).toBeFocused();
  const requests: string[] = [];
  page.on('request', request => { if (/\/api\/(rates|catalog|auth)/.test(request.url())) requests.push(request.url()); });
  await page.goto('/');
  await expect(page).toHaveURL(/\/indices$/);
  await expect(page.locator('.hybrid-row')).toHaveCount(40);
  expect(requests).toEqual([]);
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Converter', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42.50');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42.50');
  await page.getByRole('button', { name: 'Make Converter default', exact: true }).click();
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('42.50');
  await page.goto('/indices');
  await expect(page.getByRole('button', { name: 'Make Indices default', exact: true })).toBeVisible();
});

async function headerAppearance(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  return page.locator('.app-header, .header-brand, .brand-word, .module-chevron, .header-tools .menu-wrap > button').evaluateAll(elements => elements.map(element => {
    const { y, width, height } = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    // Modules share vertical geometry and controls; each header follows its own content width.
    return { y, width: element.matches('.app-header') ? undefined : width, height, padding: style.padding, font: style.font, gap: style.gap, border: style.border, background: style.backgroundColor };
  }));
}

for (const width of [320, 360, 375, 390, 760, 768, 800, 1000, 1024, 1280]) test(`${width}: shared headers keep square controls on one row without overlap`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await page.addInitScript(() => localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR'] }, device: { defaultModule: 'indices', countdownStyle: 'dots' } })));
  await page.goto('/?module=converter');
  await expect(page.getByRole('button', { name: 'Make Converter default' })).toBeVisible();
  const edges = await page.locator('.app-header, .workspace').evaluateAll(elements => elements.map(element => {
    const { left, right } = element.getBoundingClientRect();
    return { left, right };
  }));
  expect(edges[0]).toEqual(edges[1]);
  const boxes = await page.locator('.header-brand, .header-tools > button, .header-tools .menu-wrap > button, .refresh-trigger').evaluateAll(elements => elements.map(element => {
    const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
    return { left, right, top, bottom, width, height };
  }));
  for (let i = 0; i < boxes.length; i++) {
    expect(boxes[i].left).toBeGreaterThanOrEqual(0);
    expect(boxes[i].right).toBeLessThanOrEqual(width);
    expect(boxes[i].width).toBeGreaterThanOrEqual(30);
    expect(boxes[i].height).toBeGreaterThanOrEqual(30);
    if (i > 0) expect(boxes[i].height).toBeCloseTo(boxes[i].width, 1);
    expect(Math.abs(boxes[i].top + boxes[i].height / 2 - boxes[0].top - boxes[0].height / 2)).toBeLessThan(1);
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
    }
  }
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const signal = await headerAppearance(page);
  expect(signal[0].height).toBe(width <= 790 ? 65 : 77);
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Indices', exact: true }).click();
  await expect(page.locator('#indices-page')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch to Pocket appearance' })).toBeEnabled();
  expect(await headerAppearance(page)).toEqual(signal);
  const indicesEdges = await page.locator('.app-header, .page-head, .hybrid-layout').evaluateAll(elements => elements.map(element => {
    const { left, right } = element.getBoundingClientRect();
    return { left, right };
  }));
  expect(indicesEdges).toHaveLength(3);
  for (const edge of indicesEdges.slice(1)) expect(edge).toEqual(indicesEdges[0]);
  await page.getByRole('button', { name: 'Switch to Pocket appearance' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-design', 'pocket');
  const pocket = await headerAppearance(page);
  await page.getByRole('button', { name: /^Choose module/ }).click();
  await page.getByRole('menuitem', { name: 'Converter', exact: true }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Switch to Signal appearance' })).toBeEnabled();
  expect(await headerAppearance(page)).toEqual(pocket);
});

test('unavailable device storage keeps startup and appearance switching usable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Denied', 'SecurityError'); } }));
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('1');
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
});

test('an uncached offline default falls back to the converter without forgetting the preference', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes: ['USD'] }, device: { defaultModule: 'indices' } }));
    Object.defineProperty(navigator, 'onLine', { get: () => false });
  });
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toBeEditable();
  await expect(page.getByRole('button', { name: 'Make Converter default' })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('noat-device')!).device.defaultModule)).toBe('indices');
});
