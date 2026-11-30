import { test, expect } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390,1200]) for (const countdownStyle of ['dots', 'rail']) {
  test(`warning opens without moving currency content (${theme}, ${width}, ${countdownStyle})`, async ({ page }) => {
    await page.setViewportSize({width,height:900});
    await page.clock.setFixedTime(new Date('2026-11-24T12:00:00Z'));
    await page.addInitScript(settings => localStorage.setItem('noat-demo-device', JSON.stringify(settings)),{theme,countdownStyle});
    await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
    await page.route('**/api/catalog',r=>r.fulfill({json:{schemaVersion:1,assets:pocketAssets}}));
    await page.route('**/api/rates/latest',r=>r.fulfill({json:fixtureSnapshot}));
    await page.goto('/');
    const row=page.locator('#watchlist article[data-code="EUR"]');
    await expect(row.getByRole('textbox')).toHaveValue('115.00');
    await page.evaluate(()=>document.fonts.ready);
    const positions=()=>row.locator('.identity, .row-amount').evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}));
    const before=await positions();
    await expect(row.locator('.rate-dot')).toHaveCount(1);
    await expect(page.locator('.rate-warning')).toHaveCount(0);
    await expect(page.locator('.refresh-countdown')).toHaveAttribute('data-warning', 'true');
    await expect(page.locator('.refresh-countdown')).toHaveAttribute('data-style', countdownStyle);
    await expect(page.getByRole('button',{name:'Rate status',exact:true})).toHaveCount(1);
    await page.getByRole('button',{name:'Rate status',exact:true}).click();
    await expect(page.locator('#rate-status')).toBeVisible();
    await expect(page.locator('[data-warning-code="EUR"] time').first()).toHaveText('2w');
    expect(await positions()).toEqual(before);
    await expect(page.locator('[data-warning-code]')).toHaveCount(6);
    await expect(page.locator('[data-warning-code]').first()).toHaveAttribute('data-warning-code', 'GBP');
    await expect(page.getByRole('heading', { name: 'Rate status', exact: true })).toBeVisible();
    await expect(page.locator('#rate-status')).not.toContainText('Rate delayed');
    await expect(page.locator('[data-warning-code="USD"] time')).toHaveText('2w');
    await expect(page.locator('#watchlist article[data-code="USD"] .rate-dot')).toHaveCount(1);
    await expect(page.locator('[data-warning-code="EUR"]')).toHaveText(/^EUR\s*2w$/);
    await expect(page.locator('[data-warning-code="GBP"]')).toHaveCount(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#rate-status')).not.toBeVisible();
    await expect(page.getByRole('heading',{name:'Currencies',exact:true})).toHaveCount(0);
    await expect(row.getByText('No history',{exact:true})).toHaveCount(0);
    await row.getByRole('button',{name:'Chart for EUR',exact:true}).click();
    await expect(page.getByRole('dialog',{name:'GBP to EUR history'})).toBeVisible();
  });
}

test('current rates have no warning icon',async({page})=>{
  await page.clock.setFixedTime(new Date('2026-11-09T12:02:00Z'));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog',r=>r.fulfill({json:{schemaVersion:1,assets:pocketAssets}}));
  await page.route('**/api/rates/latest',r=>r.fulfill({json:fixtureSnapshot}));
  await page.goto('/');
  await expect(page.getByRole('textbox',{name:'EUR amount',exact:true})).toHaveValue('115.00');
  await expect(page.getByRole('button',{name:'Rate status',exact:true})).toHaveCount(1);
  await expect(page.locator('.refresh-countdown')).toHaveAttribute('data-warning', 'false');
  await expect(page.locator('.rate-dot')).toHaveCount(0);
});


test('the toolbar lists only affected displayed currencies and tracks base changes', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00Z'));
  const quotes = {...fixtureSnapshot.quotes, GBP: {...fixtureSnapshot.quotes.GBP, observedAt:'2026-11-24T11:30:00.000Z', receivedAt:'2026-11-24T11:31:00.000Z'}};
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog',r=>r.fulfill({json:{schemaVersion:1,assets:pocketAssets}}));
  await page.route('**/api/rates/latest',r=>r.fulfill({json:{...fixtureSnapshot, quotes}}));
  await page.goto('/');
  await expect(page.getByRole('textbox',{name:'USD amount',exact:true})).toHaveValue('125.00');
  await expect(page.locator('#watchlist article[data-code="USD"] .rate-dot')).toHaveCount(0);
  await expect(page.locator('#watchlist article[data-code="EUR"] .rate-dot')).toHaveCount(1);
  await page.getByRole('button',{name:'Rate status',exact:true}).click();
  await expect(page.locator('[data-warning-code="USD"]')).toHaveCount(0);
  await expect(page.locator('[data-warning-code="EUR"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Use Euro as base'}).click();
  await expect(page.locator('#watchlist article[data-code="EUR"] .rate-dot')).toHaveCount(0);
  await page.getByRole('button',{name:'Rate status',exact:true}).click();
  await expect(page.locator('[data-warning-code]').first()).toHaveAttribute('data-warning-code', 'EUR');
  await expect(page.locator('[data-warning-code="EUR"]')).toHaveCount(1);
  await expect(page.locator('[data-warning-code="GBP"]')).toHaveCount(0);
  await expect(page.locator('[data-warning-code="USD"]')).toHaveCount(0);
});


test('a delayed base does not mark USD or fresh currency quotes as delayed', async ({page}) => {
  await page.clock.setFixedTime(new Date('2026-11-24T12:00:00Z'));
  const quotes = Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code,
    code === 'GBP' || quote.source === 'identity' ? quote : {...quote, observedAt:'2026-11-24T11:30:00.000Z', receivedAt:'2026-11-24T11:31:00.000Z'}]));
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog',r=>r.fulfill({json:{schemaVersion:1,assets:pocketAssets}}));
  await page.route('**/api/rates/latest',r=>r.fulfill({json:{...fixtureSnapshot,quotes}}));
  await page.goto('/');
  await expect(page.getByRole('textbox',{name:'EUR amount',exact:true})).toHaveValue('115.00');
  await page.getByRole('button',{name:'Rate status',exact:true}).click();
  await expect(page.locator('[data-warning-code]')).toHaveCount(1);
  const marked = await page.locator('#watchlist article:has(.rate-dot)').evaluateAll(rows => rows.map(row => row.getAttribute('data-code')));
  const listed = await page.locator('[data-warning-code]').evaluateAll(rows => rows.map(row => row.getAttribute('data-warning-code')));
  expect(listed).toEqual(['GBP', ...marked]);
  await expect(page.locator('[data-warning-code="USD"]')).toHaveCount(0);
    await expect(page.locator('#watchlist article[data-code="USD"] .rate-dot')).toHaveCount(0);
  await expect(page.locator('[data-warning-code="GBP"] time')).toHaveText('2w');
  await expect(page.locator('#watchlist article[data-code="EUR"] .rate-dot')).toHaveCount(0);
});

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) {
  test(`USD dataset age agrees across row, base and status (${theme}, ${width})`, async ({page}) => {
    await page.setViewportSize({width, height:900});
    await page.clock.setFixedTime(new Date('2026-11-24T12:00:00Z'));
    await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({theme})), theme);
    let fresh = false;
    await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
    await page.route('**/api/catalog', r => r.fulfill({json:{schemaVersion:1, assets:pocketAssets}}));
    await page.route('**/api/rates/latest', r => {
      const quotes = Object.fromEntries(Object.entries(fixtureSnapshot.quotes).map(([code, quote]) => [code,
        quote.source === 'identity' ? quote : {...quote, source:'frankfurter', cadence:'daily', timePrecision:'date',
          observedAt:undefined, observedOn:fresh ? '2026-11-24' : '2026-11-18', receivedAt:'2026-11-24T12:00:00.000Z'}]));
      return r.fulfill({json:{...fixtureSnapshot, revision:fresh ? 2 : 1, generatedAt:'2026-11-24T12:00:00.000Z', quotes}});
    });
    await page.goto('/');
    await page.getByText('Updates connected',{exact:true}).waitFor();
    const rowDot = page.locator('#watchlist article[data-code="USD"] .rate-dot');
    await expect(rowDot).toHaveAttribute('title','Exchange-rate data delayed · 6d');
    await page.getByRole('button',{name:'Rate status',exact:true}).click();
    await expect(page.locator('[data-warning-code="USD"] time')).toHaveText('6d');
    await expect(page.locator('[data-warning-code="USD"] time')).toHaveAttribute('datetime','2026-11-18');
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Use US dollar as base',exact:true}).click();
    const baseIcon = page.locator('.base-paper .rate-label');
    await expect(baseIcon).toHaveAttribute('title','Exchange-rate data delayed · 6d');
    await expect(page.locator('#watchlist article[data-code="USD"] .rate-dot')).toHaveCount(0);
    await page.getByRole('button',{name:'Rate status',exact:true}).click();
    await expect(page.locator('[data-warning-code]').first()).toHaveAttribute('data-warning-code','USD');
    await expect(page.locator('[data-warning-code="USD"]')).toHaveCount(1);
    await expect(page.locator('[data-warning-code="USD"] time')).toHaveText('6d');
    await page.reload();
    await page.getByText('Updates connected',{exact:true}).waitFor();
    await expect(baseIcon).toHaveAttribute('title','Exchange-rate data delayed · 6d');
    await expect(page.getByRole('textbox',{name:'USD amount',exact:true})).toHaveValue('100');
    await expect(page.getByRole('textbox',{name:'EUR amount',exact:true})).toHaveValue('92.00');
    fresh = true;
    await page.reload();
    await page.getByText('Updates connected',{exact:true}).waitFor();
    await expect(baseIcon).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Rate status',exact:true})).toHaveCount(1);
  await expect(page.locator('.refresh-countdown')).toHaveAttribute('data-warning', 'false');
  });
}
