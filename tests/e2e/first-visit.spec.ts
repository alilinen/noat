import { expect, test, type Page } from '@playwright/test';
import { firstVisitCatalog as catalog, firstVisitSnapshot as snapshot } from '../fixtures/first-visit.ts';

const field = (page: Page, code: string) => page.getByRole('article', { name: `Base currency ${code}`, exact: true }).getByRole('textbox');
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('noat-device')!));
async function bootstrap(page: Page, currency: string | null, hold: Promise<void> = Promise.resolve()) {
  await page.route('**/api/rates/bootstrap', async route => {
    await hold;
    await route.fulfill({ json: { schemaVersion: 1, catalog, snapshot },
      headers: { 'X-Noat-Transport': 'poll', ...(currency ? { 'X-Noat-Currency': currency } : {}) } });
  });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
});

for (const [currency, bases] of [
  ['GBP', ['GBP', 'USD', 'EUR']], ['USD', ['USD', 'EUR']], ['EUR', ['EUR', 'USD']],
  ['JPY', ['JPY', 'USD', 'EUR']], [null, ['USD', 'EUR']], ['ZZZ', ['USD', 'EUR']]
] as const) test(`fresh ${currency ?? 'unknown'} visit gets usable, unique bases and an amount of one`, async ({ page }) => {
  await bootstrap(page, currency);
  const requests: string[] = [];
  page.on('request', request => { if (request.resourceType() === 'fetch') requests.push(request.url()); });
  await page.goto('/');
  await expect(field(page, bases[0])).toHaveValue('1');
  await expect.poll(async () => (await saved(page))?.device.bases).toEqual(bases);
  expect((await saved(page)).preferences.codes).toEqual(['USD', 'EUR', 'JPY', 'GBP', 'CNY']);
  await expect(page.getByRole('textbox', { name: 'CNY amount', exact: true })).not.toHaveValue('');
  expect(requests.filter(url => url.endsWith('/api/rates/bootstrap'))).toHaveLength(1);
  expect(requests.every(url => url.startsWith('http://127.0.0.1:'))).toBe(true);
});

test('a late country hint cannot replace an amount or open preferences', async ({ page }) => {
  let release!: () => void;
  await bootstrap(page, 'GBP', new Promise<void>(resolve => release = resolve));
  await page.goto('/');
  await expect(field(page, 'USD')).toHaveValue('1');
  await field(page, 'USD').fill('42.5');
  release();
  await expect(page.getByRole('textbox', { name: 'CNY amount', exact: true })).toHaveValue('306.00');
  await expect(field(page, 'USD')).toHaveValue('42.5');
  expect((await saved(page)).device.bases).toEqual(['USD', 'EUR']);
  await page.reload();
  await expect(field(page, 'USD')).toHaveValue('42.5');
});

test('opening preferences before rates arrive freezes the setup being edited', async ({ page }) => {
  let release!: () => void;
  await bootstrap(page, 'GBP', new Promise<void>(resolve => release = resolve));
  await page.goto('/');
  await page.getByRole('button', { name: 'Menu', exact: true }).click();
  await page.getByRole('button', { name: 'Preferences', exact: true }).click();
  release();
  await expect(page.getByRole('dialog', { name: 'Preferences', exact: true })).toBeVisible();
  await expect.poll(async () => (await saved(page))?.preferences.home).toBe('USD');
});

test('returning users retain their stack, comparison order, custom defaults and working amount', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('noat-device')) return;
    localStorage.setItem('noat-device', JSON.stringify({ v: 2,
      preferences: { v: 2, home: 'AUD', codes: ['CAD', 'GBP'] },
      device: { bases: ['AUD', 'JPY', 'GBP'], amounts: { AUD: '10' } },
      conversion: { code: 'AUD', raw: '42.5', baseEdits: { AUD: '42.5' } }
    }));
  });
  await bootstrap(page, 'GBP');
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'CAD amount' })).not.toHaveValue('');
  await expect(field(page, 'AUD')).toHaveValue('42.5');
  const setup = await saved(page);
  expect(setup.preferences).toEqual({ v: 2, home: 'AUD', codes: ['CAD', 'GBP'] });
  expect(setup.device.bases).toEqual(['AUD', 'JPY', 'GBP']);
  expect(setup.device.amounts).toEqual({ AUD: '10' });
});

test('an existing indices setup also prevents location personalisation', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('noat-indices-view', JSON.stringify({ v: 1, codes: ['JPY', 'GBP'] })));
  await bootstrap(page, 'GBP');
  await page.goto('/');
  await expect(page.getByRole('textbox', { name: 'CNY amount' })).toHaveValue('7.20');
  await expect(field(page, 'USD')).toHaveValue('1');
  expect(await saved(page)).toBeNull();
});

test('new defaults and location persist without installing a PWA and never follow a later country', async ({ page }) => {
  await bootstrap(page, 'GBP');
  await page.goto('/');
  await expect.poll(async () => (await saved(page))?.preferences.home).toBe('GBP');
  await bootstrap(page, 'JPY');
  await page.reload();
  await expect(field(page, 'GBP')).toHaveValue('1');
  await page.getByRole('button', { name: 'Use US dollar as base', exact: true }).click();
  await expect(field(page, 'USD')).toHaveValue('1');
});
