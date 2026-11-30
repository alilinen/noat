import { test, expect } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import { populatedPreviews } from '../fixtures/history.ts';

for (const theme of ['pocket', 'signal']) test(`${theme}: production CSP protects the shell and permits charts, edits and offline workers`, async ({ page, context }) => {
  const violations: string[] = [];
  await page.exposeFunction('cspViolation', (directive: string) => violations.push(directive));
  await page.addInitScript(theme => {
    addEventListener('securitypolicyviolation', event => (window as any).cspViolation(event.violatedDirective));
    if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-device', JSON.stringify({ v: 2, preferences: { v: 2, home: 'GBP', codes: ['USD', 'EUR'] }, device: { theme, bases: ['GBP'], amounts: {}, previewRange: '7D' } }));
  }, theme);
  await page.route('**/api/**', r => r.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/bootstrap', r => r.fulfill({ json: { schemaVersion: 1, catalog: pocketAssets, snapshot: fixtureSnapshot } }));
  await page.route('**/api/rates/previews?*', r => r.fulfill({ json: populatedPreviews(['USD', 'EUR']) }));
  const response = (await page.goto('/'))!;
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  expect(response.headers()['x-frame-options']).toBe('DENY');
  expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  const csp = await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content');
  expect(csp).toMatch(/script-src 'self' 'sha256-/);
  expect(csp).not.toContain('unsafe-eval');
  await page.getByRole('textbox', { name: 'GBP amount', exact: true }).fill('25');
  await page.getByRole('button', { name: 'Chart for EUR', exact: true }).click();
  await expect(page.locator('.chart-coverage')).toContainText('8/8 samples');
  await page.getByRole('button', { name: 'Close chart', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'GBP amount', exact: true })).toHaveValue('25');
  expect(violations).toEqual([]);
  await page.evaluate(() => { const script = document.createElement('script'); script.textContent = 'window.untrustedScriptRan = true'; document.body.appendChild(script); });
  await expect.poll(() => violations.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as any).untrustedScriptRan)).toBeUndefined();
});
