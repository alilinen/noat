import { expect, test } from '../fixtures/existing-device.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) {
  test(`${theme} ${width}: blank space beside preference dropdowns dismisses without reopening`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
    await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
    await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
    await page.goto('/');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('button', { name: 'Preferences', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Preferences', exact: true });
    for (const name of ['Countdown animation', 'Decimal places', 'Preview chart']) {
      const select = page.getByRole('combobox', { name, exact: true });
      const value = await select.inputValue();
      const bounds = await select.boundingBox();
      // This gap used to be inside the wrapping label, so a dismissal click
      // also activated the select and immediately reopened its native popup.
      const gap = { x: bounds!.x - 10, y: bounds!.y + bounds!.height / 2 };
      // Native OS popup state is not reliable in headless Chromium. Check the
      // activation that caused the reopen here; verify dismissal in the live browser.
      await page.getByRole('searchbox', { name: 'Search base currencies' }).focus();
      await page.mouse.click(gap.x, gap.y);
      await expect(select).not.toBeFocused();
      await expect(select).toHaveValue(value);
      await expect(dialog).toBeVisible();
    }
    await page.getByLabel('Decimal places', { exact: true }).selectOption('4');
    await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('button', { name: 'Preferences', exact: true }).click();
    await expect(page.getByLabel('Decimal places', { exact: true })).toHaveValue('4');
  });
}
