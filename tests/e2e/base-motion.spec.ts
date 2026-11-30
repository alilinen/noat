import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';

for (const theme of ['pocket', 'signal']) for (const width of [390, 1200]) for (const direction of ['left', 'right'] as const) {
  test(`${theme} base handoff does not animate the replacement back in (${direction}, ${width})`, async ({page}) => {
    await page.setViewportSize({width,height:900});
    await page.addInitScript(theme => localStorage.setItem('noat-demo-device', JSON.stringify({theme})), theme);
    await page.route('**/api/rates/bootstrap', route => route.fulfill({ status: 404, json: {} }));
  await page.route('**/api/rates/archive?*', route => route.fulfill({ status: 503, json: {} }));
    await page.route('**/api/catalog', r=>r.fulfill({json:{schemaVersion:1,assets:pocketAssets}}));
    await page.route('**/api/rates/latest', r=>r.fulfill({json:fixtureSnapshot}));
    await page.goto('/');
    await page.getByText('Updates connected',{exact:true}).waitFor();
    await expect(page.getByRole('status', { name: 'Loading Noat', exact: true })).toHaveCount(0);
    await page.evaluate(()=>document.fonts.ready);
    const card=page.locator('.base-card');
    const typography = (layer: string) => card.locator(`${layer} .unit, ${layer} .amount`).evaluateAll(elements => elements.map(el => {
      const style = getComputedStyle(el);
      return { size: style.fontSize, weight: style.fontWeight, color: style.color, padding: style.padding };
    }));
    const incomingTypography = await typography(direction === 'left' ? '.stack-near' : '.return-paper');
    const box=(await card.boundingBox())!;
    const x=direction==='left'?box.x+box.width-35:box.x+35;
    const y=box.y+25;
    await page.mouse.move(x,y); await page.mouse.down();
    await page.mouse.move(x+(direction==='left'?-130:130),y,{steps:8});
    // Record real rendered transforms across the commit, rather than only its final state.
    await page.evaluate(()=>{
      const card=document.querySelector<HTMLElement>('.base-card')!;
      const face=card.querySelector<HTMLElement>('.base-paper')!;
      const samples:{code:string; x:number; y:number}[]=[];
      (window as any).__baseMotion=samples;
      const end=performance.now()+750;
      const sample=()=>{
        const m=new DOMMatrixReadOnly(getComputedStyle(face).transform);
        samples.push({code:card.dataset.code!,x:m.m41,y:m.m42});
        if(performance.now()<end) requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.mouse.up();
    const next=direction==='left'?'USD':'CAD';
    await expect(card).toHaveAttribute('data-code',next);
    await page.waitForTimeout(800);
    expect(await typography('.base-paper'), 'Currency symbol and amount must retain their typography at the handoff').toEqual(incomingTypography);
    const samples=await page.evaluate(()=> (window as any).__baseMotion as {code:string;x:number;y:number}[]);
    const replacement=samples.filter(s=>s.code===next);
    expect(replacement.length).toBeGreaterThan(3);
    expect(replacement.filter(s=>Math.abs(s.x)>1||Math.abs(s.y)>1), 'New base must already occupy the resting position after the old card leaves').toEqual([]);
  });
}
