import { expect, test } from '../fixtures/existing-device.ts';
import { pocketAssets } from '../../src/lib/domain/catalog.ts';
import { fixtureSnapshot } from '../fixtures/pocket.ts';
import { reusablePackFixture } from '../fixtures/history.ts';

for (const fault of ['limited', 'missing-static']) test(`${fault}: history failure never retries an expensive legacy route`, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('noat-device', JSON.stringify({v:2,
    preferences:{v:2,home:'GBP',codes:['EUR']},device:{theme:'pocket',bases:['GBP'],previewRange:'7D',amounts:{}}})));
  const legacy: string[]=[];
  page.on('request',request=>{if(/\/api\/rates\/(archive|history|previews)\?/.test(request.url()))legacy.push(request.url());});
  await page.route('**/api/**',route=>route.fulfill({status:503,json:{}}));
  await page.route('**/api/rates/bootstrap',route=>route.fulfill({json:{schemaVersion:1,catalog:pocketAssets,snapshot:{...fixtureSnapshot,dataKind:'market'}}}));
  await page.routeWebSocket('**/api/rates/stream',socket=>socket.close());
  await page.route('**/api/rates/packs?*',route=>{
    if(fault==='limited')return route.fulfill({status:429,json:{error:'Too many history requests'}});
    const p=new URL(route.request().url()).searchParams;
    return route.fulfill({json:reusablePackFixture(p.get('period')!,p.get('symbols')!.split(','))});
  });
  await page.route('**/history/v2/**',route=>{
    const path=new URL(route.request().url()).pathname;
    if(!path.endsWith('/index.json'))return route.fulfill({status:404,json:{}});
    const year=new Date().getUTCFullYear(),code=path.split('/').at(-2)!;
    return route.fulfill({json:{v:2,code,through:year-1,generatedAt:new Date().toISOString(),packs:{[`${year-5}:${year-1}`]:'0'.repeat(64)}}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Chart for EUR',exact:true}).click();
  const panel=page.getByRole('dialog',{name:'GBP to EUR history'});
  await panel.getByRole('button',{name:'5Y',exact:true}).click();
  await expect(panel.getByText('Reference history is unavailable.',{exact:true})).toBeVisible();
  expect(legacy).toEqual([]);
});
