import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
  await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
  await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
});

test('normal calculator entry starts empty, gates apply and keeps the caret and focus during keypad presses', async ({ page }) => {
  await page.goto('/');
  const base = page.getByRole('button', { name: 'Base calculator', exact: true });
  await base.click();
  const dialog = page.getByRole('dialog', { name: 'Calculator' });
  const input = dialog.getByRole('textbox', { name: 'Calculation' });
  const apply = dialog.getByRole('button', { name: 'Use total in GBP' });
  await expect(input).toHaveValue(''); await expect(input).toBeFocused(); await expect(apply).toBeDisabled();
  await expect(dialog.getByRole('heading')).toHaveCount(0);
  expect((await dialog.boundingBox())!.width).toBe(400);
  await input.fill('2+3*4');
  await expect(dialog.locator('output')).toHaveText('14');
  await input.evaluate(el => (el as HTMLInputElement).setSelectionRange(1, 1));
  const ring = await input.evaluate(el => getComputedStyle(el).outlineStyle);
  const zero = await dialog.getByRole('button', { name: '0', exact: true }).boundingBox();
  await page.mouse.move(zero!.x + zero!.width / 2, zero!.y + zero!.height / 2);
  await page.mouse.down();
  await expect(input).toBeFocused();
  expect(await input.evaluate(el => getComputedStyle(el).outlineStyle)).toBe(ring);
  await page.mouse.up();
  expect(await input.evaluate(el => getComputedStyle(el).outlineStyle)).toBe(ring);
  await expect(input).toHaveValue('20+3*4'); await expect(input).toBeFocused();
  expect(await input.evaluate(el => (el as HTMLInputElement).selectionStart)).toBe(2);
  await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(input).toHaveValue('');
  await input.fill('1/0'); await expect(apply).toBeDisabled(); await expect(dialog.locator('#calc-error')).toHaveText('Cannot divide by zero.');
  await input.press('Enter'); await expect(dialog).toBeVisible();
  await input.press('Escape'); await expect(dialog).toHaveCount(0); await expect(base).toBeFocused();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('100');
});

test('base apply replaces all memory, row apply preserves it, reload and Reset restore configured defaults', async ({ page }) => {
  await page.goto('/');
  const amount = (code: string) => page.getByRole('textbox', { name: `${code} amount`, exact: true });
  const select = (name: string) => page.getByRole('button', { name: `Use ${name} as base`, exact: true }).click();
  const baseCalc = page.getByRole('button', { name: 'Base calculator', exact: true });
  const input = page.getByRole('textbox', { name: 'Calculation' });
  const reset = page.getByRole('button', { name: 'Reset all base amounts' });
  await amount('GBP').fill('42'); await select('US dollar'); await amount('USD').fill('7');
  await baseCalc.click(); await input.fill('2+3*4'); await input.press('=');
  await expect(amount('USD')).toHaveValue('14'); await expect(reset).toBeVisible();
  await select('British pound'); await expect(amount('GBP')).toHaveValue('14');
  await amount('GBP').fill('23');
  await page.getByRole('button', { name: 'Options for EUR' }).click();
  await page.getByRole('button', { name: 'Calculator for EUR' }).click();
  await expect(input).toHaveValue(''); await input.fill('10'); await input.press('Enter');
  await expect(amount('EUR')).toHaveValue('10');
  await expect(page.getByRole('button', { name: 'Options for EUR' })).toBeFocused();
  await page.reload(); await expect(amount('EUR')).toHaveValue('10');
  await select('US dollar'); await expect(amount('USD')).toHaveValue('14');
  await select('British pound'); await expect(amount('GBP')).toHaveValue('23');
  await reset.click(); await expect(amount('GBP')).toHaveValue('100'); await expect(reset).toHaveCount(0);
  await select('US dollar'); await expect(amount('USD')).toHaveValue('100');
  await amount('USD').fill('100.00'); await expect(reset).toHaveCount(0);
  await amount('USD').fill('100.000000000000000001'); await expect(reset).toBeVisible();
  await select('British pound'); await expect(reset).toBeVisible();
  await reset.click(); await page.reload(); await select('US dollar'); await expect(amount('USD')).toHaveValue('100');
});

for (const theme of ['pocket', 'signal']) {
  test(`${theme} calculator supports keyboard and keypad editing at mobile width with exact Reset defaults`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(theme => localStorage.setItem('noat-device', JSON.stringify({ v: 2,
      preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR'] }, device: { theme, bases: ['GBP', 'USD'], amounts: { GBP: '10', USD: '20' } }
    })), theme);
    await page.goto('/');
    const reset = page.getByRole('button', { name: 'Reset all base amounts' });
    const base = page.getByRole('button', { name: 'Base calculator', exact: true });
    const amount = page.getByRole('textbox', { name: 'GBP amount', exact: true });
    await amount.fill('10.00'); await expect(reset).toHaveCount(0);
    await base.click();
    const dialog = page.getByRole('dialog', { name: 'Calculator' });
    const input = dialog.getByRole('textbox', { name: 'Calculation' });
    expect((await dialog.boundingBox())!.width).toBeLessThanOrEqual(366);
    await input.fill('2/3'); await expect(dialog.locator('output')).toHaveText('0.6666666666666667');
    await dialog.getByRole('button', { name: 'Close calculator' }).click();
    await expect(base).toBeFocused(); await expect(amount).toHaveValue('10.00');
    await base.click(); await expect(input).toHaveValue('');
    await dialog.getByRole('button', { name: '2', exact: true }).click();
    await dialog.getByRole('button', { name: 'Change sign' }).click();
    await expect(input).toHaveValue('−2');
    await dialog.getByRole('button', { name: 'Backspace' }).click();
    await expect(input).toHaveValue('−');
    await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
    for (const key of ['2', 'Add', 'Multiply', '3']) await dialog.getByRole('button', { name: key, exact: true }).click();
    await expect(input).toHaveValue('2×3');
    await dialog.getByRole('button', { name: 'Use total in GBP' }).click();
    await expect(amount).toHaveValue('6');
    await reset.click(); await expect(amount).toHaveValue('10');
    await page.getByRole('button', { name: 'Use US dollar as base' }).click();
    await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('20');
    await expect(reset).toHaveCount(0);
    await page.getByRole('textbox', { name: 'EUR amount', exact: true }).fill('100');
    await expect(reset).toBeVisible();
    await reset.click(); await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).toHaveValue('20');
  });
}

test('tiny exact calculator totals apply and survive reload without truncation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Base calculator', exact: true }).click();
  const tiny = `0.${'0'.repeat(140)}1`;
  const input = page.getByRole('textbox', { name: 'Calculation' });
  await input.fill(`${tiny}*2`); await input.press('Enter');
  const amount = page.getByRole('textbox', { name: 'GBP amount', exact: true });
  await expect(amount).toHaveValue(`0.${'0'.repeat(140)}2`);
  await expect(page.getByRole('textbox', { name: 'USD amount', exact: true })).not.toHaveValue('');
  await page.reload(); await expect(amount).toHaveValue(`0.${'0'.repeat(140)}2`);
  await page.getByRole('button', { name: 'Base calculator', exact: true }).click();
  await input.fill(`.${'0'.repeat(500)}1/3`); await input.press('Enter');
  const repeating = `0.${'0'.repeat(501)}3333333333333333`;
  await expect(amount).toHaveValue(repeating);
  await page.reload(); await expect(amount).toHaveValue(repeating);
});

test('Reset sees an unrounded conversion even when the base display rounds to its default', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'USD amount', exact: true }).fill('125.001');
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('100.00');
  await expect(page.getByRole('button', { name: 'Reset all base amounts' })).toBeVisible();
});
