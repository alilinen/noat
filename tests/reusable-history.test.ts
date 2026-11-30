import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SqliteDatabase } from '../src/lib/server/node/database.ts';
import { responseCache } from '../src/lib/server/node/response-cache.ts';
import { reusablePacksResponse } from '../src/lib/server/reusable-packs.ts';
import { reusableHistory, type PackStorage } from '../src/lib/stores/reusable-history.ts';
import { unpackHistory } from '../src/lib/domain/archive-packs.ts';
import { archivedSeries } from '../src/lib/server/reference-history.ts';
import { parseHistoryPack, parsePackIndex } from '../src/lib/domain/history-packs.ts';
import { exportHistoryPacks } from '../scripts/history/export-packs.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { writeCatalog } from '../src/lib/server/rates.ts';
const now=Date.parse('2026-11-28T12:00:00Z');
function storage(){const data=new Map<string,any>();return {read:async(keys:string[])=>keys.map(key=>data.get(key)??null),save:async(records:any[])=>{records.forEach(({key,...entry})=>data.set(key,entry));}} satisfies PackStorage;}
async function fixture(t:any){
 const dir=await mkdtemp(join(tmpdir(),'noat-reusable-test-')),path=join(dir,'history.sqlite'),db=new SqliteDatabase(path);db.migrate();
 t.after(async()=>{db.close();await rm(dir,{recursive:true,force:true});});
 await writeCatalog(db,[...pocketAssets,{...pocketAssets[0],code:'GIP'}]);
 for(const year of ['2024','2025','2026'])for(const code of ['GBP','EUR','JPY']){
  const values=['2024','2025','2026'].includes(year)?Array.from({length:25},(_,i)=>[`${year}-11-${String(i+1).padStart(2,'0')}`,code==='GBP'?.8:code==='JPY'?150+i:.9+i*.001]):[];
  const at='2026-11-27T10:00:00.000Z',json=JSON.stringify(values);
  await db.prepare('INSERT INTO reference_years(asset_code,year,observations_json,fetched_at) VALUES (?,?,?,?)').bind(code,year,json,at).run();
  await db.prepare('INSERT INTO reference_months(asset_code,month,observations_json,content_hash,fetched_at) VALUES (?,?,?,?,?)').bind(code,year+'-11',json,'test',at).run();
 }
 return {dir,path,db};
}
test('currency packs reuse overlapping batches and cache hits need no DB or admission',async t=>{
 const {db}=await fixture(t),cache=responseCache();let admitted=0;
 const get=(symbols:string,store:any=db)=>reusablePacksResponse(new URL('https://noat.test/api/rates/packs?period=2026&symbols='+symbols),store,cache,now,async()=>{admitted++;return true;});
 let response=await get('GBP,EUR');assert.equal(response.status,200);assert.match(response.headers.get('server-timing')!,/2 archive rows read/);
 response=await get('EUR,JPY,GBP');assert.equal(response.status,200);assert.match(response.headers.get('server-timing')!,/1 archive rows read/);
 response=await reusablePacksResponse(new URL('https://noat.test/api/rates/packs?period=2026&symbols=JPY,EUR'),undefined,cache,now,async()=>false);assert.equal(response.status,200);assert.match(response.headers.get('server-timing')!,/0 archive rows read/);assert.equal(admitted,2);
 assert.equal(((await response.json()) as {archive:{months:number}}).archive.months,0);
 for(const query of ['period=2027&symbols=GBP','period=2026&symbols=GBP,GBP','period=1948:2025&symbols=GBP,EUR,JPY','period=2026&symbols=GBP&url=https://example.invalid'])assert.equal((await reusablePacksResponse(new URL('https://noat.test/api/rates/packs?'+query),db,cache,now)).status,400);
 assert.equal((await reusablePacksResponse(new URL('https://noat.test/api/rates/packs?period=2025&symbols=GBP'),db,cache,now,async()=>false)).status,429);
});
test('simultaneous overlapping batches share each missing currency once',async t=>{
 const {db}=await fixture(t),cache=responseCache();let cost=0;
 const batches=Array.from({length:30},(_,i)=>i%2?'EUR,JPY':'GBP,EUR');
 const responses=await Promise.all(batches.map(symbols=>reusablePacksResponse(new URL('https://concurrent.noat.test/api/rates/packs?period=2026&symbols='+symbols),db,cache,now,async amount=>{cost+=amount;return true;})));
 assert.ok(responses.every(response=>response.status===200));
 const reads=responses.reduce((sum,response)=>sum+Number(/desc="(\d+)/.exec(response.headers.get('server-timing')!)![1]),0);
 assert.equal(reads,3);assert.equal(cost,44);
});
test('distinct cold work is bounded, shared work still completes, and capacity is released',async t=>{
 const {db}=await fixture(t);let entered=0,release!:()=>void,ready!:()=>void;
 const gate=new Promise<void>(resolve=>release=resolve),started=new Promise<void>(resolve=>ready=resolve);
 const get=(host:number,admit:()=>Promise<boolean>)=>reusablePacksResponse(new URL(`https://cold-${host}.noat.test/api/rates/packs?period=2026&symbols=EUR`),db,undefined,now,admit);
 const requests=Array.from({length:8},(_,i)=>get(i,async()=>{if(++entered===8)ready();await gate;return true;}));
 await started;
 let overflowWork=0;
 assert.equal((await get(9,async()=>{overflowWork++;return true;})).status,429);
 const shared=get(0,async()=>{throw Error('Shared work must not be charged twice');});
 release();
 assert.ok((await Promise.all([...requests,shared])).every(r=>r.status===200));
 assert.equal(overflowWork,0);
 assert.equal((await get(10,async()=>true)).status,200);
});
test('published history and reusable recent packs preserve all chart values, pegs and daily detail',async t=>{
 const {db,path,dir}=await fixture(t),output=join(dir,'published');await exportHistoryPacks(path,output,now);
 const emptyIndex=JSON.parse(await readFile(join(output,'GIP/index.json'),'utf8'));
 await exportHistoryPacks(path,output,now+1000);
 assert.deepEqual(JSON.parse(await readFile(join(output,'GIP/index.json'),'utf8')).packs,emptyIndex.packs);
 const cache=responseCache(),disk=storage();let api=0,staticReads=0,offline=false;
 const http=(async(input:any)=>{
  if(offline)throw new Error('Offline');const url=new URL(String(input),'https://noat.test');
  if(url.pathname.startsWith('/history/v2/')){staticReads++;try{return new Response(await readFile(join(output,url.pathname.slice('/history/v2/'.length))),{headers:{'content-type':'application/json'}});}catch{return new Response('',{status:404});}}
  api++;return reusablePacksResponse(url,db,cache,now);
 }) as typeof fetch;
 let load=reusableHistory(disk,http,()=>now);
 for(const range of ['7D','1M','1Y','5Y','Max'] as const)for(const [base,target] of [['GBP','EUR'],['USD','GIP']]){
  const actual=await unpackHistory(await load(`/api/rates/history?base=${base}&target=${target}&range=${range}`));
  assert.deepEqual((actual as any).series,(await archivedSeries(db,base,target,range,now)).body.series);
 }
 const before=api;
 const reused=await load('/api/rates/history?base=EUR&target=GBP&range=5Y');assert.equal(api,before);assert.equal(reused.archive?.months,0);
 await load('/api/rates/previews?base=GBP&symbols=EUR,JPY&range=5Y');assert.equal(api,before+1);
 assert.ok(staticReads>0);
 offline=true;load=reusableHistory(disk,http,()=>now);
 const actual=await unpackHistory(await load('/api/rates/history?base=EUR&target=GBP&range=5Y'));
 assert.deepEqual((actual as any).series,(await archivedSeries(db,'EUR','GBP','5Y',now)).body.series);
});
test('published packs fail closed on a bad checksum or missing file and do not trigger a database fallback',async t=>{
 const {path,dir}=await fixture(t),output=join(dir,'published');await exportHistoryPacks(path,output,now);
 for(const mode of ['corrupt','missing']){
  const requests:string[]=[];
  const load=reusableHistory(storage(),(async(input:any)=>{
   const url=new URL(String(input),'https://noat.test');requests.push(url.pathname+url.search);
   if(url.pathname.includes('/packs/')){
    if(mode==='missing')return new Response('',{status:404});
    const pack=JSON.parse(await readFile(join(output,url.pathname.slice('/history/v2/'.length)),'utf8'));pack.values[0][1]+=1;return Response.json(pack);
   }
   if(url.pathname.endsWith('/index.json'))return new Response(await readFile(join(output,url.pathname.slice('/history/v2/'.length))));
   return Response.json({v:2,period:'2026',packs:[{v:2,code:'GBP',period:'2026',fetchedAt:new Date(now).toISOString(),values:[]}]});
  }) as typeof fetch,()=>now);
  await assert.rejects(()=>load('/api/rates/history?base=USD&target=GBP&range=5Y'),mode==='corrupt'?/checksum/:/unavailable/);
  assert.ok(requests.filter(path=>path.startsWith('/api/')).every(path=>path.includes('period=2026&')));
 }
});
test('corrupt dates, rates, indexes and failed admission cannot become trusted history',()=>{
 const pack={v:2,code:'GBP',period:'2026',fetchedAt:new Date(now).toISOString(),values:[['2026-01-01',.8]]};
 assert.ok(parseHistoryPack(pack));
 assert.equal(parseHistoryPack({...pack,values:[['2025-01-01',.8]]}),null);
 assert.equal(parseHistoryPack({...pack,values:[['2026-01-01',.8],['2026-01-01',.9]]}),null);
 assert.equal(parseHistoryPack({...pack,values:[['2026-01-01',Infinity]]}),null);
 assert.equal(parsePackIndex({v:2,code:'GBP',through:2025,generatedAt:new Date(now).toISOString(),packs:{'2025':'https://evil.invalid'}}),null);
});
test('a missing current pack can be timestamped after the request started without being rejected as future data',async()=>{
 let clock=now;
 const load=reusableHistory(storage(),(async()=>{
  clock+=100;
  return Response.json({v:2,period:'2026-11',packs:[{v:2,code:'GBP',period:'2026-11',fetchedAt:new Date(clock).toISOString(),values:[]}]});
 }) as typeof fetch,()=>clock);
 const result=await unpackHistory(await load('/api/rates/history?base=USD&target=GBP&range=7D'));
 assert.equal((result as any).series.points.length,0);
});
