import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { buildIntraday, intradaySeries, parsePreviews } from '../../src/lib/domain/history.ts';
import { historyAssets, populatedHistory, populatedPreviews } from '../fixtures/history.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/rates/intraday?*', r => { const u=new URL(r.request().url());return r.fulfill({json:buildIntraday([],u.searchParams.get('base')!,u.searchParams.get('symbols')!.split(','),'24H')}); });
  // The original chart fixtures represent the supported older-backend protocol.
  await page.route('**/api/rates/packs?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: [...pocketAssets.filter(asset => !historyAssets.some(item => item.code === asset.code)), ...historyAssets] } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
  await page.route('**/api/account', route => route.fulfill({ json: { enabled: false, user: null } }));
});

test('a complete twelve-row 7D batch survives reload with history APIs offline', async ({ page }) => {
  const codes = historyAssets.slice(0, 12).map(asset => asset.code), batch = populatedPreviews(codes);
  expect(parsePreviews(batch)).not.toBeNull();
  let online = true;
  await page.route('**/api/rates/previews?*', route => online ? route.fulfill({ json: batch }) : route.abort());
  await page.addInitScript(codes => {
    if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes }, device: { previewRange: '7D', theme: 'pocket', bases: ['GBP'], amounts: {} } }));
  }, codes);
  await page.goto('/');
  await expect(page.locator('.sparkline svg:has(polyline, circle)')).toHaveCount(12);
  await expect(page.getByText('History cannot be saved on this device.', { exact: false })).toHaveCount(0);
  // Opening a chart gives IndexedDB's write transaction time to finish through a visible user flow.
  await page.getByRole('button', { name: `Chart for ${codes[0]}`, exact: true }).click();
  await page.getByRole('button', { name: '7D', exact: true }).click();
  await expect(page.locator('.chart-coverage')).toContainText('8/8 samples');
  online = false; await page.reload();
  await expect(page.locator('.sparkline svg:has(polyline, circle)')).toHaveCount(12);
  await page.getByRole('button', { name: `Chart for ${codes[11]}`, exact: true }).click();
  await page.getByRole('button', { name: '7D', exact: true }).click();
  await expect(page.locator('.chart-coverage')).toContainText('8/8 samples');
  await expect(page.getByRole('button', {name:'7D',exact:true})).toHaveAttribute('aria-pressed','true');
});

test('adding comparison 51 retains batched history, including on a partial failure', async ({ page }) => {
  const codes = historyAssets.slice(0, 51).map(asset => asset.code), requests: string[][] = [];
  let failLast = false;
  await page.route('**/api/rates/previews?*', route => {
    const url = new URL(route.request().url()), symbols = url.searchParams.get('symbols')!.split(',');
    requests.push(symbols);
    if (failLast && symbols.includes(codes[50])) return route.fulfill({ status: 503 });
    return route.fulfill({ json: populatedPreviews(symbols, url.searchParams.get('base')!) });
  });
  await page.addInitScript(codes => {
    if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes }, device: { previewRange: '7D', theme: 'pocket', bases: ['GBP'], amounts: {} } }));
  }, codes.slice(0, 50));
  await page.goto('/');
  await expect(page.locator('.sparkline svg:has(polyline, circle)')).toHaveCount(50);
  await expect(page.getByText('History cannot be saved on this device.', { exact: false })).toHaveCount(0);
  failLast = true;
  await page.getByRole('button', { name: 'Add currency', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Your currencies', exact: true });
  await picker.getByRole('searchbox', { name: 'Search currencies' }).fill(codes[50]);
  await picker.getByRole('button', { name: `${codes[50]} ${historyAssets[50].name}`, exact: true }).click();
  await picker.getByRole('button', { name: 'Done', exact: true }).click();
  await expect(page.locator('.sparkline')).toHaveCount(51);
  await expect(page.locator('.sparkline svg:has(polyline, circle)')).toHaveCount(50);
  await page.getByRole('button', { name: `Chart for ${codes[0]}`, exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Update unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Close chart', exact: true }).click();
  expect(requests.every(symbols => symbols.length <= 50)).toBe(true);
  expect(requests.filter(symbols => symbols.includes(codes[50]))).toHaveLength(1);
  failLast = false;
  await page.reload();
  await expect(page.locator('.sparkline svg:has(polyline, circle)')).toHaveCount(51);
  await page.getByRole('button', { name: `Chart for ${codes[50]}`, exact: true }).click();
  await page.getByRole('button', { name: '7D', exact: true }).click();
  await expect(page.locator('.chart-coverage')).toContainText('8/8 samples');
});

test('history cache enforces UTF-8 entry and total-byte bounds', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const moduleUrl = '/src/lib/storage/public-cache.ts';
    const api = await import(moduleUrl);
    const parse = (value: unknown) => typeof value === 'string' ? value : null;
    let oversizedRejected = false;
    try { await api.saveHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR', 'é'.repeat(8 * 1024 * 1024), parse); }
    catch { oversizedRejected = true; }
    const value = 'x'.repeat(13 * 1024 * 1024);
    for (let i = 0; i < 4; i++) await api.saveHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR&batch=' + i, value, parse, i + 1);
    const oldest = await api.readHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR&batch=0', parse, 1000, 5);
    const newest = await api.readHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR&batch=3', parse, 1000, 5);
    for (let i = 0; i < 25; i++) await api.saveHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR&entry=' + i, 'x', parse, 10 + i);
    const countEvicted = await api.readHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR&entry=0', parse, 1000, 35);
    const countKept = await api.readHistoryCache('/api/rates/intraday?base=GBP&symbols=EUR&entry=24', parse, 1000, 35);
    return { oversizedRejected, oldest: oldest === null, newestLength: newest?.data.length, countEvicted: countEvicted === null, countKept: countKept?.data };
  });
  expect(result).toEqual({ oversizedRejected: true, oldest: true, newestLength: 13 * 1024 * 1024, countEvicted: true, countKept: 'x' });
});

test('late chunks from the previous base cannot replace the current watchlist history', async ({ page }) => {
  const codes = historyAssets.slice(0, 51).map(asset => asset.code);
  let release!: () => void, waiting = 0;
  const delayed = new Promise<void>(resolve => release = resolve);
  await page.route('**/api/rates/previews?*', async route => {
    const url = new URL(route.request().url()), base = url.searchParams.get('base')!;
    if (base === 'GBP') { waiting++; await delayed; }
    return route.fulfill({ json: populatedPreviews(url.searchParams.get('symbols')!.split(','), base) });
  });
  await page.addInitScript(codes => localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes }, device: { previewRange: '7D', theme: 'pocket', bases: ['GBP', 'EUR'], amounts: {} } })), codes);
  await page.goto('/');
  await expect.poll(() => waiting).toBeGreaterThanOrEqual(2);
  await page.getByRole('button', { name: 'Use Euro as base', exact: true }).click();
  await expect(page.locator('.sparkline svg:has(polyline, circle)')).toHaveCount(50);
  release();
  await page.getByRole('button', { name: `Chart for ${codes[0]}`, exact: true }).click();
  await expect(page.locator('.chart-coverage')).toContainText('8/8 samples');
  await expect(page.locator('.chart-sources')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close chart', exact: true }).click();
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'About', exact: true }).click();
  await page.getByRole('button', { name: /^Data sources/ }).click();
  await expect(page.locator('.history-provenance')).toContainText('EUR/');
  await expect(page.locator('.history-provenance')).not.toContainText('GBP/');
});

test('each mini chart opens the configured 24H range, retaining a manual choice while open', async ({ page }) => {
  const codes = ['JPY','EUR'], source = populatedHistory(codes);
  const daily = Object.fromEntries(codes.map(code => [code, intradaySeries(source, code, '24H')!]));
  daily.EUR = { ...daily.EUR, points: daily.EUR.points.map((p,i) => ({...p,carried:i>0})) };
  await page.route('**/api/rates/intraday?*', r => r.fulfill({json:{...source,range:'24H',series:daily}}));
  await page.route('**/api/rates/previews?*', r => r.fulfill({json:populatedPreviews(codes)}));
  await page.addInitScript(() => localStorage.setItem('noat-device',JSON.stringify({v:2,preferences:{v:2,home:'GBP',codes:['JPY','EUR']},device:{theme:'pocket',bases:['GBP'],amounts:{}}})));
  await page.goto('/');
  const jpy=page.getByRole('button',{name:'Chart for JPY',exact:true}), eur=page.getByRole('button',{name:'Chart for EUR',exact:true});
  await expect(jpy).toHaveAttribute('data-range','24H');
  await expect(eur).toHaveAttribute('data-range','24H');
  await jpy.click();
  await expect(page.getByRole('button',{name:'24H',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'48H',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'7D',exact:true}).click();
  await expect(page.getByRole('button',{name:'7D',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Close chart',exact:true}).click();
  await eur.click();
  await expect(page.getByRole('button',{name:'24H',exact:true})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Close chart',exact:true}).click();
  await jpy.click();
  await expect(page.getByRole('button',{name:'24H',exact:true})).toHaveAttribute('aria-pressed','true');
});
