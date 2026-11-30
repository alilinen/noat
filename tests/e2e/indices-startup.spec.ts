import { expect, test } from '../fixtures/existing-device.ts';
import type { IndexSummary, IndexHistory } from '../../src/lib/domain/indices.ts';
import { indexFixture } from '../fixtures/indices.ts';

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => release = resolve);
  return { promise, release };
}

for (const theme of ['pocket', 'signal']) test(`${theme}: saved indices appear first and stay interactive throughout a newer history refresh`, async ({ page }) => {
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  const { summary, history } = indexFixture();
  const newerSummary = structuredClone(summary), newerHistory = structuredClone(history);
  newerSummary.fetchedAt = newerHistory.fetchedAt = new Date(Date.parse(summary.fetchedAt) + 86_400_000).toISOString();
  newerSummary.currencies.find(currency => currency.code === 'GBP')!.value += 10;
  newerHistory.series.find(series => series.code === 'GBP')!.points.at(-1)![1] += 10;
  const latest = gate(), chart = gate();
  let updating = false, failed = false;
  await page.route('**/api/indices/summary?*', async route => {
    if (failed) { await route.fulfill({ status: 503, json: {} }); return; }
    if (updating) await latest.promise;
    await route.fulfill({ json: updating ? newerSummary : summary });
  });
  await page.route('**/api/indices/history?*', async route => {
    if (failed) { await route.fulfill({ status: 503, json: {} }); return; }
    if (updating) await chart.promise;
    const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
    const data = updating ? newerHistory : history;
    await route.fulfill({ json: { ...data, series: data.series.filter(series => codes.includes(series.code)) } });
  });
  try {
    await page.goto('/indices?period=1M');
    await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
    await expect.poll(() => page.evaluate(async () => {
      const open = indexedDB.open('keyval-store');
      await new Promise<void>(resolve => open.onsuccess = () => resolve());
      const read = open.result.transaction('keyval').objectStore('keyval').get('noat-cache-index-v2:indices');
      await new Promise<void>(resolve => read.onsuccess = () => resolve());
      open.result.close(); return Object.keys(read.result?.entries ?? {}).length;
    })).toBe(4);
    await page.addInitScript(() => {
      const request = window.fetch.bind(window);
      (window as any).__indicesRefresh = [];
      window.fetch = (...args) => {
        if (String(args[0]).includes('/api/indices/summary')) (window as any).__indicesRefresh.push({
          rows: document.querySelectorAll('.hybrid-row').length,
          saved: document.querySelector('.stamp')?.textContent?.includes('Saved')
        });
        return request(...args);
      };
    });
    updating = true;
    await page.reload();
    await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
    await expect.poll(() => page.evaluate(() => (window as any).__indicesRefresh)).toEqual([{ rows: 40, saved: true }]);
    await page.locator('#combined-chart').focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('End');
    const dates = await page.locator('.trend-selection-caption > span').innerText();
    const stats = (await page.getByRole('table', { name: 'Selected period statistics' }).textContent())!;
    await page.locator('#combined-chart').evaluate(element => element.setAttribute('data-kept-chart', 'yes'));
    latest.release();
    await expect(page.getByRole('button', { name: /^Remove GBP, Pound sterling,/ }).locator('.number')).toHaveText(newerSummary.currencies.find(currency => currency.code === 'GBP')!.value.toFixed(2));
    await expect(page.locator('.stamp')).toContainText('Saved');
    await expect(page.locator('#combined-chart')).toHaveAttribute('data-kept-chart', 'yes');
    await expect(page.getByRole('table', { name: 'Selected period statistics' })).toHaveText(stats);
    chart.release();
    await expect(page.locator('.stamp')).toContainText('Daily');
    await expect(page.locator('#combined-chart')).toHaveAttribute('data-kept-chart', 'yes');
    await expect(page.locator('.trend-selection-caption > span')).toHaveText(dates);
    await expect(page.getByRole('table', { name: 'Selected period statistics' })).not.toHaveText(stats);
    await expect.poll(() => page.evaluate(async () => {
      const open = indexedDB.open('keyval-store');
      await new Promise<void>(resolve => open.onsuccess = () => resolve());
      const read = open.result.transaction('keyval').objectStore('keyval').get('noat-cache-record-v2:indices:history:1M:GBP');
      await new Promise<void>(resolve => read.onsuccess = () => resolve());
      open.result.close(); return read.result?.data?.fetchedAt;
    })).toBe(newerHistory.fetchedAt);
    updating = false;
    await page.reload();
    await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
    await expect(page.getByText('Update unavailable · saved indices')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Remove GBP, Pound sterling,/ }).locator('.number')).toHaveText(newerSummary.currencies.find(currency => currency.code === 'GBP')!.value.toFixed(2));
    failed = true;
    await page.reload();
    await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
    await expect(page.getByText('Update unavailable · saved indices')).toBeVisible();
  } finally { latest.release(); chart.release(); }
});

for (const route of ['/', '/indices']) test(`${route}: stalled storage cannot hold the page or its server data closed`, async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { value: { open() { return {}; } } });
  });
  if (route === '/') {
    const { pocketAssets } = await import('../../src/lib/domain/catalog.ts');
    const { fixtureSnapshot } = await import('../fixtures/pocket.ts');
    await page.route('**/api/rates/bootstrap', route => route.fulfill({ headers: { 'X-Noat-Transport': 'poll' }, json: { schemaVersion: 1, catalog: pocketAssets, snapshot: { ...fixtureSnapshot, dataKind: 'market' } } }));
    await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
  } else {
    const { summary, history } = indexFixture();
    await page.route('**/api/indices/summary?*', r => r.fulfill({ json: summary }));
    await page.route('**/api/indices/history?*', r => {
      const codes = new URL(r.request().url()).searchParams.get('codes')!.split(',');
      return r.fulfill({ json: { ...history, series: history.series.filter(s => codes.includes(s.code)) } });
    });
  }
  await page.goto(route);
  if (route === '/') {
    await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toBeEditable();
    await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('125.00');
  } else {
    await expect(page.locator('.hybrid-row')).toHaveCount(40);
    await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  }
});
