import { test as base, expect } from '@playwright/test';

// These regression scenarios exercise the setup used before first-visit
// personalisation. Explicit saves in a test always take precedence. Truly fresh
// visits are covered by first-visit.spec.ts without this fixture.
export const test = base.extend<{ existingDevice: void }>({
  existingDevice: [async ({ page }, use) => {
    await page.addInitScript(() => {
      try {
        if (!localStorage.getItem('noat-device') && !localStorage.getItem('noat-demo-device')) {
          localStorage.setItem('noat-demo-device', '{}');
        }
      } catch { /* Storage-denial scenarios intentionally have no saved setup. */ }
    });
    await use();
  }, { auto: true }]
});
export { expect };
