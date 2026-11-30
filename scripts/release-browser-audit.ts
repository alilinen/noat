// Local production-server audit; no provider fixtures or production credentials.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
const origin = process.argv[2] ?? 'http://127.0.0.1:4211';
assert(['127.0.0.1', 'localhost'].includes(new URL(origin).hostname), 'Use a local server');
const catalog = await (await fetch(`${origin}/api/catalog`)).json();
const snapshot = await (await fetch(`${origin}/api/rates/latest`)).json();
assert.equal(snapshot.dataKind, 'market');
const usable = catalog.assets.filter((asset: { code: string }) => Number.isFinite(snapshot.quotes[asset.code]?.usdRate) && snapshot.quotes[asset.code].usdRate > 0);
assert(usable.length >= 170, 'Need 170 positive quoted catalog assets');
const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE });
try {
  const results = [];
  for (const width of [1200, 390]) for (const theme of ['pocket', 'signal']) {
    const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce', isMobile: width === 390, hasTouch: width === 390 });
    const page = await context.newPage();
    await page.addInitScript(theme => {
      if (!localStorage.getItem('noat-device')) localStorage.setItem('noat-demo-device', JSON.stringify({ theme }));
    }, theme);
    const requests: string[] = [], logs: string[] = [];
    page.on('request', request => requests.push(request.url() + (request.postData() ?? '')));
    page.on('console', message => logs.push(message.text()));
    await page.goto(origin);
    const usd = page.getByRole('textbox', { name: 'USD amount', exact: true });
    await usd.waitFor();
    await page.waitForFunction(() => !!document.querySelector<HTMLInputElement>('input[aria-label="USD amount"]')?.value);
    const coldReadyMs = await page.evaluate(() => performance.now());
    await page.evaluate(async () => { await document.fonts.ready; await navigator.serviceWorker.ready; });
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    const beforeFocus = await page.evaluate(() => ({ values: [...document.querySelectorAll<HTMLInputElement>('input[data-amount]')].map(input => input.value), device: localStorage.getItem('noat-device') }));
    await usd.focus(); await usd.evaluate(input => (input as HTMLInputElement).select());
    await page.getByRole('textbox', { name: 'GBP amount', exact: true }).focus();
    const afterFocus = await page.evaluate(() => ({ values: [...document.querySelectorAll<HTMLInputElement>('input[data-amount]')].map(input => input.value), device: localStorage.getItem('noat-device') }));
    assert.deepEqual(afterFocus, beforeFocus, 'Focus alone must not change conversion or base memory');
    const latency = await page.evaluate(async () => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="GBP amount"]')!;
      const output = document.querySelector<HTMLInputElement>('input[aria-label="USD amount"]')!;
      const times = [];
      for (let i = 0; i < 30; i++) {
        const previous = output.value;
        const start = performance.now();
        input.value = `${832741 + i}.29`;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        if (output.value === previous) throw new Error('Conversion did not respond before animation frame');
        times.push(performance.now() - start);
      }
      return times.sort((a, b) => a - b);
    });
    assert(!requests.some(value => /8327\d\d\.29/.test(value)), 'Entered amount leaked into request');
    assert(!logs.some(value => /8327\d\d\.29/.test(value)), 'Entered amount leaked into console');
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Horizontal overflow');
    await page.keyboard.press('Tab');
    await page.getByRole('textbox', { name: 'GBP amount', exact: true }).focus();
    const geometry = await page.evaluate(() => {
      const input = document.querySelector<HTMLInputElement>('input[aria-label="GBP amount"]')!;
      const style = getComputedStyle(input);
      const paper = document.querySelector<HTMLElement>('.base-paper')!;
      const inputBox = input.getBoundingClientRect(), paperBox = paper.getBoundingClientRect();
      return { outline: style.outlineWidth, outlineStyle: style.outlineStyle, padding: style.paddingLeft, numbers: style.fontFamily, cardHeight: paperBox.height, ledge: getComputedStyle(document.querySelector('.base-layout')!).getPropertyValue('--ledge').trim(), ringFits: inputBox.left - 2 >= paperBox.left && inputBox.right + 2 <= paperBox.right && inputBox.top - 2 >= paperBox.top && inputBox.bottom + 2 <= paperBox.bottom };
    });
    assert.equal(geometry.outline, '2px'); assert.equal(geometry.outlineStyle, 'solid'); assert.equal(geometry.padding, '6px'); assert(geometry.ringFits);
    assert(geometry.numbers.includes(theme === 'pocket' ? 'DM Sans' : 'IBM Plex Mono'));
    if (theme === 'signal') assert.equal(geometry.cardHeight, 62);
    else assert.equal(geometry.ledge, '8px');
    await page.screenshot({ path: `/private/tmp/noat-release-${theme}-${width}.png`, fullPage: true });
    await context.setOffline(true);
    await page.reload();
    await page.waitForFunction(() => !!document.querySelector<HTMLInputElement>('input[aria-label="USD amount"]')?.value);
    const cachedOfflineReadyMs = await page.evaluate(() => performance.now());
    results.push({ geometry, width, theme, reducedMotion: true, coldReadyMs, cachedOfflineReadyMs, inputFrameMs: { samples: latency.length, median: latency[15], p95: latency[28], max: latency[29] } });
    await context.close();
  }
  console.log(JSON.stringify({ measuredAt: new Date().toISOString(), browser: browser.version(), usableAssets: usable.length, dataKind: snapshot.dataKind, revision: snapshot.revision, sources: [...new Set(Object.values(snapshot.quotes).map((quote: any) => quote.source))], results }, null, 2));
} finally { await browser.close(); }
