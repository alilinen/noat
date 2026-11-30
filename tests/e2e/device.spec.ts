import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets, type Asset } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

const bitcoin: Asset = { code: 'BTC', name: 'Bitcoin', symbol: '₿', type: 'crypto', precision: 8,
  sources: ['frankfurter'], history: { intraday: false, reference: true } };
test.beforeEach(async ({ page }) => {
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: [...pocketAssets, bitcoin] } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
});

test('Wallet and Index share base memory, preserve the row order, and return focus from preferences', async ({ page }) => {
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const amount = (code: string) => page.getByRole('textbox', { name: `${code} amount`, exact: true });
  await amount('GBP').fill('42.50');
  const base = page.getByRole('article', { name: 'Base currency GBP' });
  await base.press('ArrowRight');
  await expect(page.getByText('Same as base')).toBeVisible();
  await expect(amount('USD')).toHaveCount(1);
  await expect(amount('USD')).toHaveValue('100');
  await amount('USD').fill('7');
  await page.getByRole('button', { name: 'Use British pound as base' }).click();
  await expect(amount('GBP')).toHaveValue('42.50');
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await menu.click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Signal' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(menu).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
  await page.reload();
  await expect(amount('GBP')).toHaveValue('42.50');
  await page.getByRole('button', { name: 'Use British pound as base' }).press('ArrowRight');
  await expect(page.getByRole('button', { name: 'Use US dollar as base' })).toHaveAttribute('aria-current', 'true');
  await expect(amount('USD')).toHaveValue('7');
  await expect(page.locator('#watchlist article')).toHaveCount(5);
});

test('the picker, empty comparison list and comparison order stay independent of the base stack', async ({ page }) => {
  await page.goto('/');
  const add = page.getByRole('button', { name: 'Add currency', exact: true });
  await add.click();
  const picker = page.getByRole('dialog', { name: 'Your currencies' });
  for (const asset of pocketAssets.filter(asset => asset.code !== 'GBP')) {
    const choice = picker.getByRole('button', { name: `${asset.code} ${asset.name}`, exact: true });
    await choice.press('Enter');
    await expect(choice).toBeFocused();
    await expect(choice).toHaveAttribute('aria-pressed', 'false');
  }
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(add).toBeFocused();
  await expect(page.getByText('Add a currency to compare with your base.')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Selected base currencies' }).getByRole('button')).toHaveCount(5);
  await page.reload();
  await expect(page.locator('#watchlist article')).toHaveCount(0);
  await add.click();
  await picker.getByRole('button', { name: 'GBP British pound' }).click();
  await picker.getByRole('button', { name: 'Crypto' }).click();
  await picker.getByRole('button', { name: 'BTC Bitcoin' }).click();
  await picker.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('article', { name: 'British pound', exact: true }).getByText('Same as base')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'BTC amount' })).toHaveValue('');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  await page.locator('.order-settings summary').click();
  await page.getByRole('button', { name: 'Reorder BTC', exact: true }).press('ArrowUp');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.locator('#watchlist article').first()).toHaveAttribute('data-code', 'BTC');
  await expect(page.getByRole('list', { name: 'Selected base currencies' }).getByRole('button')).toHaveCount(5);
});

test('making a sixth base requires a choice, cancels cleanly and preserves the replaced comparison', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Updates connected', { exact: true }).waitFor();
  const options = page.getByRole('button', { name: 'Options for AUD' });
  await options.press('Enter');
  const makeBase = page.getByRole('button', { name: 'Make AUD the base' });
  await expect(makeBase).toBeFocused();
  await makeBase.click();
  const replace = page.getByRole('dialog', { name: 'Replace a base currency' });
  await replace.press('Escape');
  await expect(options).toBeFocused();
  await expect(page.getByRole('article', { name: 'Base currency GBP' })).toBeVisible();
  await options.click(); await makeBase.click();
  await replace.getByRole('button', { name: 'Replace CAD with AUD' }).click();
  await expect(page.getByRole('article', { name: 'Base currency AUD' })).toBeFocused();
  const matching = page.getByRole('article', { name: 'Australian dollar', exact: true });
  await expect(matching.getByText('-', { exact: true })).toBeVisible();
  await expect(matching.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Canadian dollar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use Canadian dollar as base' })).toHaveCount(0);
});

test('an old Signal setup recalls its crypto base before network data arrives and upgrades once', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('initialised')) return;
    localStorage.setItem('noat-demo-preferences', JSON.stringify({ v: 1, home: 'BTC', codes: ['JPY', 'BTC', 'GBP'] }));
    localStorage.setItem('noat-demo-device', JSON.stringify({ theme: 'signal', bases: ['GBP', 'BTC'], amounts: { BTC: '.5', GBP: '23' } }));
    localStorage.setItem('noat-demo-amount', JSON.stringify({ code: 'BTC', raw: '.007' }));
    sessionStorage.setItem('initialised', '1');
  });
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.abort());
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-design', 'signal');
  await expect(page.getByRole('textbox', { name: 'BTC amount' })).toHaveValue('.007');
  await expect(page.locator('#watchlist article')).toHaveCount(2);
  await page.getByRole('button', { name: 'Use British pound as base' }).click();
  await expect(page.getByRole('textbox', { name: 'GBP amount' })).toHaveValue('23');
  await page.reload();
  await expect(page.getByRole('article', { name: 'Base currency GBP' })).toBeVisible();
  await page.getByRole('button', { name: 'Use Bitcoin as base' }).click();
  await expect(page.getByRole('textbox', { name: 'BTC amount' })).toHaveValue('.007');
});

test('storage denial keeps the session editable and corrupt settings start safely', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('noat-device', 'broken JSON');
    Storage.prototype.setItem = () => { throw new DOMException('Storage denied', 'QuotaExceededError'); };
  });
  await page.goto('/');
  await expect(page.getByText('Saved setup could not be read. Using the starting setup.')).toBeVisible();
  await page.getByRole('textbox', { name: 'USD amount' }).fill('25');
  await expect(page.getByText('Device storage unavailable. Changes last for this visit.')).toBeVisible();
  await page.getByRole('button', { name: 'Use Euro as base' }).click();
  await page.getByRole('button', { name: 'Use US dollar as base' }).click();
  await expect(page.getByRole('textbox', { name: 'USD amount' })).toHaveValue('25');
});

test('desktop and narrow touch layouts keep the coin marks, wide input and keyboard focus in both appearances', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.goto('/');
  await page.getByText('Updates connected', { exact: true }).waitFor();
  const columns = () => page.locator('#watchlist').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
  expect(await columns()).toBe(3);
  await page.setViewportSize({ width: 390, height: 700 });
  expect(await columns()).toBe(2);
  const base = page.locator('.base-paper');
  const wide = await base.locator('input').boundingBox();
  expect(wide!.width).toBeGreaterThan(140);
  await page.getByRole('button', { name: 'Switch to Signal appearance' }).click();
  await expect(base).toHaveCSS('background-color', 'rgb(214, 232, 193)');
  expect((await base.boundingBox())!.height).toBe(62);
  const options = page.getByRole('button', { name: 'Options for EUR' });
  await options.press('Enter');
  await expect(page.getByRole('button', { name: 'Make EUR the base' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(options).toBeFocused();
  await expect(page.locator('.wordmark')).toHaveAttribute('src', '/noat-logo-white.svg');
  // The first DOM flag belongs to the closed compact editor and is lazy-loaded.
  // Verify the active Signal tab rather than forcing hidden images to load.
  const mark = page.locator('.base-list [aria-current="true"] .flag');
  await mark.scrollIntoViewIfNeeded();
  await expect(mark).toBeVisible();
  await expect.poll(() => mark.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('saving a single base uses its configured amount and cancelling a later draft keeps that setup', async ({ page }) => {
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  const settings = async () => { await menu.click(); await page.getByRole('button', { name: 'Preferences', exact: true }).click(); };
  await settings();
  for (const code of ['GBP', 'USD', 'EUR', 'JPY', 'CAD']) await page.getByRole('button', { name: `Remove ${code} from base currencies` }).click();
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByText('Choose at least one base currency.')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search base currencies' }).fill('AUD');
  await page.getByRole('button', { name: 'Add AUD to base currencies' }).click();
  const start = page.getByRole('textbox', { name: 'Starting amount for AUD' });
  await start.fill('oops');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(start).toBeFocused();
  await start.fill('32.75');
  await page.getByRole('button', { name: 'Save preferences' }).click();
  await expect(page.getByRole('textbox', { name: 'AUD amount' })).toHaveValue('32.75');
  await expect(page.getByRole('button', { name: 'Next base currency' })).toHaveCount(0);
  await settings();
  await start.fill('54');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'AUD amount' })).toHaveValue('32.75');
});

test('older app versions leave a newer device record intact while the in-memory converter works', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('noat-device', '{"v":99,"future":"keep"}'));
  await page.goto('/');
  await page.getByRole('textbox', { name: 'GBP amount' }).fill('8');
  await expect(page.getByRole('textbox', { name: 'USD amount' })).toHaveValue('10.00');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('noat-device')!))).toEqual({ v: 99, future: 'keep' });
});
