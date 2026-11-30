import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { buildIntraday } from '../../src/lib/domain/history.ts';
import { reusablePackFixture } from '../fixtures/history.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) {
  test(`${theme} ${width}: a centered history loader never moves to the refresh corner on completion`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
    await page.route('**/api/**', route => route.fulfill({ status: 503, json: {} }));
    await page.routeWebSocket('**/api/rates/stream', socket => socket.close());
    await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
    await page.route('**/api/catalog', route => route.fulfill({ json: { schemaVersion: 1, assets: pocketAssets } }));
    await page.route('**/api/rates/latest', route => route.fulfill({ json: fixtureSnapshot }));
    await page.route('**/api/rates/intraday?*', route => {
      const url = new URL(route.request().url());
      return route.fulfill({ json: buildIntraday([], url.searchParams.get('base')!, url.searchParams.get('symbols')!.split(','), '24H') });
    });
    let release!: () => void;
    const held = new Promise<void>(resolve => release = resolve);
    const now = Date.now();
    await page.route('**/api/rates/packs?*', async route => {
      const params = new URL(route.request().url()).searchParams, period = params.get('period')!;
      if (period.length === 4) await held;
      await route.fulfill({ json: reusablePackFixture(period, params.get('symbols')!.split(','), 8, now) });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Chart for USD', exact: true }).click();
    await expect(page.locator('.chart-loading')).toHaveCount(0);
    await page.getByRole('button', { name: '1Y', exact: true }).click();
    const loader = page.locator('.chart-loading');
    await expect(loader).toBeVisible();
    await expect(loader).not.toHaveClass(/refreshing/);
    // Check the graphic itself on every painted frame and DOM update, including
    // the response/cache-write gap. A final-state assertion misses this jump.
    await page.evaluate(() => {
      const positions: { x: number; y: number }[] = [];
      const wrap = document.querySelector('.chart-wrap')!;
      const sample = () => {
        const graphic = wrap.querySelector('.chart-loading svg');
        if (!graphic) return;
        const outer = wrap.getBoundingClientRect(), inner = graphic.getBoundingClientRect();
        positions.push({ x: inner.x + inner.width / 2 - (outer.x + outer.width / 2), y: inner.y + inner.height / 2 - (outer.y + outer.height / 2) });
      };
      const observer = new MutationObserver(sample);
      observer.observe(wrap, { subtree: true, attributes: true, childList: true });
      let frame: number;
      const sampleFrame = () => { sample(); frame = requestAnimationFrame(sampleFrame); };
      sampleFrame();
      (window as any).__loaderWatch = { positions, stop: () => { observer.disconnect(); cancelAnimationFrame(frame); } };
    });
    release();
    await expect(loader).toHaveCount(0);
    await expect(page.locator('.chart-coverage')).toContainText('8/8 samples');
    const positions = await page.evaluate(() => {
      const watch = (window as any).__loaderWatch;
      watch.stop(); return watch.positions as { x: number; y: number }[];
    });
    expect(positions.length).toBeGreaterThan(0);
    for (const position of positions) {
      expect(Math.abs(position.x)).toBeLessThan(1);
      expect(Math.abs(position.y)).toBeLessThan(1);
    }
  });
}
