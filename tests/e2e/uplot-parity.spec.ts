import { expect, test } from '../fixtures/existing-device.ts';
import { indexFixture } from '../fixtures/indices.ts';

test.use({ hasTouch: true });

test('numeric scale bounds remain visible without overlapping ticks after resize and zoom', async ({ page }) => {
  await page.goto('/');
  const cases = await page.evaluate(async () => {
    const path = '/src/lib/components/time-series-plot.ts';
    const { TimeSeriesPlot } = await import(/* @vite-ignore */ path);
    const element = document.createElement('div');
    element.style.cssText = 'width:450px;height:235px;position:fixed;inset:0;background:white';
    document.body.appendChild(element);
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    let labels: { text: string; y: number }[] = [];
    CanvasRenderingContext2D.prototype.fillText = function(text, x, y, ...rest) {
      if (element.contains(this.canvas) && x / devicePixelRatio > element.clientWidth - 64) labels.push({ text, y: y / devicePixelRatio });
      return fillText.call(this, text, x, y, ...rest);
    };
    const chart = new TimeSeriesPlot(element), results = [];
    const first = Date.UTC(2026, 10, 27), last = first + 86400000;
    const frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    try {
      for (const bounds of [[1.1943, 1.1989], [.999, 1.001], [0, 0.00001]]) {
        labels = [];
        chart.update({domain:'bounds',x:[first,last],y:bounds,margins:{left:9,right:64,top:13,bottom:32},
          ink:'#555',grid:'#ddd',accent:'#345',tooltipBackground:'#fff',tooltipColor:'#111',
          xLabel:()=>'',yLabel:(v:number)=>v.toFixed(7),tooltip:()=>'',
          lines:[{color:'#345',points:[[first,bounds[0]],[last,bounds[1]]]}]});
        for (const width of [450, 320]) {
          element.style.width = `${width}px`; labels = []; chart.resize();
          chart.dispatchAction({type:'dataZoom',start:20,end:80});
          await frame();
          const ticks = [...new Map(labels.map(label=>[label.y,label])).values()].sort((a,b)=>a.y-b.y);
          results.push({width,bounds,ticks});
        }
      }
    } finally {chart.dispose();element.remove();CanvasRenderingContext2D.prototype.fillText=fillText;}
    return results;
  });
  for (const {bounds,ticks} of cases) {
    expect(ticks[0].text).toBe(bounds[1].toFixed(7));
    expect(ticks.at(-1)!.text).toBe(bounds[0].toFixed(7));
    expect(ticks[0].y).toBeCloseTo(13,0);
    expect(ticks.at(-1)!.y).toBeCloseTo(203,0);
    for (let i=1;i<ticks.length;i++) expect(ticks[i].y-ticks[i-1].y).toBeGreaterThanOrEqual(17);
  }
});

for (const theme of ['pocket', 'signal']) test(`${theme}: index tooltip, drag, pinch and theme retain selected dates`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({ theme })), theme);
  const { summary, history } = indexFixture('3M');
  await page.route('**/api/indices/summary?*', route => route.fulfill({ json: summary }));
  await page.route('**/api/indices/history?*', route => {
    const codes = new URL(route.request().url()).searchParams.get('codes')!.split(',');
    return route.fulfill({ json: { ...history, series: history.series.filter(series => codes.includes(series.code)) } });
  });
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/indices?period=3M');
  await expect(page.locator('.trend-chart-wrap')).toHaveAttribute('data-chart-ready', 'true');
  const plot = page.locator('#combined-chart canvas');
  await plot.hover({ position: { x: 145, y: 70 } });
  await expect(page.locator('.noat-plot-tooltip')).toContainText('GBP');
  await expect(page.locator('.noat-plot-tooltip')).toContainText('EUR');
  await expect(page.locator('.noat-plot-tooltip')).toContainText('USD');
  const b = (await plot.boundingBox())!;
  await page.mouse.move(b.x + 80, b.y + 80); await page.mouse.down();
  await page.mouse.move(b.x + 190, b.y + 80, { steps: 8 }); await page.mouse.up();
  const dates = await page.locator('.trend-selection-caption > span').innerText();
  const start = page.getByRole('button', { name: 'Resize selection start' });
  const before = (await start.boundingBox())!.x;
  const touch = await page.context().newCDPSession(page);
  const touches = (spread: number) => [{ id: 0, x: b.x + 140 - spread, y: b.y + 70 }, { id: 1, x: b.x + 140 + spread, y: b.y + 70 }];
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touches(35) });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches(45) });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: touches(55) });
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(async () => Math.abs((await start.boundingBox())!.x - before)).toBeGreaterThan(3);
  await expect(page.locator('.trend-selection-caption > span')).toHaveText(dates);
  const zoomed = (await start.boundingBox())!.x;
  await page.getByRole('button', { name: theme === 'pocket' ? 'Switch to Signal appearance' : 'Switch to Pocket appearance' }).click();
  await expect(page.locator('.trend-selection-caption > span')).toHaveText(dates);
  await expect.poll(async () => (await start.boundingBox())!.x).toBeCloseTo(zoomed, 1);
  await touch.detach();
  expect(errors).toEqual([]);
});
