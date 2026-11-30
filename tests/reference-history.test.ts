import type { RateDatabase } from '../src/lib/server/database.ts';
import test from 'node:test';
import {previewsResponse} from '../src/lib/server/history-previews.ts';
import {parsePreviews} from '../src/lib/domain/history.ts';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase } from './helpers/database.ts';
import { archivedSeries, referenceHistoryResponse, referenceSpan } from '../src/lib/server/reference-history.ts';
import { writeCatalog } from '../src/lib/server/rates.ts';
import { importMonth } from '../src/lib/server/reference-archive.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { parseReferenceHistory } from '../src/lib/domain/history.ts';
import { historySummary, invertHistory, scaleHistory } from '../src/lib/domain/history-view.ts';
import { archivePacksResponse } from '../src/lib/server/archive-packs.ts';
import { unpackHistory } from '../src/lib/domain/archive-packs.ts';
const now=Date.parse('2026-11-24T22:00:00Z');
const url=(query='base=GBP&target=EUR&range=1M')=>new URL('https://noat.test/api/rates/history?'+query);

test('stored chart API reads monthly/yearly packs, derives crosses and preserves exact daily selection statistics', async t=>{
 const local=testDatabase();t.after(()=>local.dispose());const db=local.env.DB;
 for(const file of ['0001_rates.sql','0003_reference_archive.sql','0004_reference_progress.sql']) await db.exec(await readFile(new URL('../migrations/sqlite/'+file,import.meta.url),'utf8'));
 const assets=[...pocketAssets,...['GIP','XOF','XAF','BTC'].map(code=>({...pocketAssets[0],code}))];await writeCatalog(db,assets);
 const rows=['18','19','20','21'].flatMap((day,i)=>[{base:'USD',quote:'GBP',date:'2026-11-'+day,rate:.8},{base:'USD',quote:'EUR',date:'2026-11-'+day,rate:[.9,1.2,.6,1][i]}]);
 await importMonth(db,assets,'2026-11',{now,http:async()=>Response.json(rows)});
 const entries=new Map<string,Response>();const cache={match:async(key:string)=>entries.get(key)?.clone(),put:async(key:string,response:Response)=>{entries.set(key,response);}} as Cache;
 const response=await referenceHistoryResponse(url(),db,cache,now);assert.equal(response.status,200);assert.equal(response.headers.get('X-Noat-History-Source'),'stored');
 const data=parseReferenceHistory(await response.json())!;assert.ok(data);assert.equal(data.series.points[0].reference?.policy,'frankfurter-usd-cross');assert.deepEqual(data.archive,{complete:false,months:1,expected:942});
 await importMonth(db,assets,'2026-11',{now,http:async()=>Response.json(rows),force:true});
 assert.equal((await db.prepare('SELECT imported_months FROM reference_sync').first<{imported_months:number}>())!.imported_months,1);
 assert.deepEqual(data.series.points.map(p=>p.value),[.9/.8,1.2/.8,.6/.8,1/.8]);
 // Cache hits succeed even when the database and admission path are unavailable.
 assert.equal((await referenceHistoryResponse(url('target=EUR&range=1M&base=GBP'),undefined,cache,now,async()=>false)).status,200);
 const long=await archivedSeries(db,'GBP','EUR','Max',now);assert.ok(parseReferenceHistory(long.body));
 assert.equal(long.body.series.detail!.values.length,4);assert.ok(long.body.series.points.length<4);
 const bounds:[number,number]=[Date.parse('2026-11-19'),Date.parse('2026-11-20')];
 assert.equal(historySummary(long.body.series,bounds).high,1.2/.8);
 assert.equal(historySummary(long.body.series,bounds).low,.6/.8);
 assert.equal(historySummary(scaleHistory(long.body.series,100),bounds).high,1.2/.8*100);
 assert.equal(historySummary(invertHistory(long.body.series),bounds).high,1/(.6/.8));
 const previewUrl=new URL('https://noat.test/api/rates/previews?base=GBP&symbols=EUR,USD');
 const preview=await previewsResponse(previewUrl,db,cache,now);assert.equal(preview.status,200);
 const previewData=parsePreviews(await preview.json())!;assert.ok(previewData);assert.equal(previewData.series.EUR.series.range,'7D');assert.deepEqual(previewData.series.EUR.series.points.map(p=>p.value),data.series.points.map(p=>p.value));
 for (const range of ['1M','5Y']) { const result=await previewsResponse(new URL(previewUrl.href+'&range='+range),db,cache,now); assert.equal(result.status,200); const batch=parsePreviews(await result.json())!; assert.ok(batch); assert.equal(batch.range,range); assert.equal(batch.series.EUR.series.range,range); }
 assert.equal((await previewsResponse(previewUrl,undefined,cache,now,async()=>false)).status,200);
 assert.equal((await previewsResponse(new URL(previewUrl.href+'&base=USD'),db,undefined,now)).status,400);
 assert.equal((await previewsResponse(new URL('https://noat.test/api/rates/previews?base=GBP&symbols=ZZZ'),db,undefined,now)).status,400);
 const missing=await archivedSeries(db,'USD','BTC','1M',now);assert.equal(missing.body.series.coverage.available,0);
 const peg=await archivedSeries(db,'USD','GIP','1M',now);assert.equal(peg.body.series.points[0].value,.8);
 const fixed=await archivedSeries(db,'XOF','XAF','1M',now);assert.ok(fixed.body.series.points.every(p=>p.value===1));
 // The browser worker receives stored packs and produces the same validated charts,
 // including reviewed pegs and full-resolution selection statistics.
 for(const [base,target,range] of [['GBP','EUR','1M'],['GBP','EUR','Max'],['USD','GIP','1M'],['XOF','XAF','1M']] as const){
  const packedUrl=new URL(`https://noat.test/api/rates/archive?base=${base}&target=${target}&range=${range}`);
  const packed=await archivePacksResponse(packedUrl,db,cache,now);assert.equal(packed.status,200);
  const decoded=parseReferenceHistory(await unpackHistory(await packed.json()));assert.ok(decoded);
  const expected=(await archivedSeries(db,base,target,range,now)).body;
  assert.deepEqual(decoded.series,expected.series);
  assert.equal((await archivePacksResponse(packedUrl,undefined,cache,now,async()=>false)).status,200);
 }
 const packedPreview=await archivePacksResponse(new URL('https://noat.test/api/rates/archive?base=GBP&symbols=EUR,USD&range=7D'),db,undefined,now);
 const unpackedPreview=parsePreviews(await unpackHistory(await packedPreview.json()))!;assert.ok(unpackedPreview);
 for(const code of ['EUR','USD']) assert.deepEqual(unpackedPreview.series[code].series,previewData.series[code].series);
 for(const query of ['base=GBP&target=EUR&range=24H','base=GBP&symbols=EUR,EUR&range=7D','base=GBP&symbols=EUR&range=Max','base=ZZZ&target=EUR&range=1M'])
  assert.equal((await archivePacksResponse(url(query),db,undefined,now)).status,400);
 await assert.rejects(unpackHistory({v:1,base:'GBP',targets:['EUR'],range:'1M',preview:false,generatedAt:new Date(now).toISOString(),rows:[['EUR','[["2026-11-20",-1]]',new Date(now).toISOString()]]}),/Invalid stored value/);
 for(const query of ['base=USD&target=EUR&range=24H','base=USD&base=EUR&target=GBP&range=1M','base=USD&target=EUR&range=1M&archive=2']) assert.equal((await referenceHistoryResponse(url(query),db)).status,400);
 assert.equal((await referenceHistoryResponse(url('base=ZZZ&target=EUR&range=1M'),db,undefined,now)).status,400);
 assert.equal((await referenceHistoryResponse(url(),db,undefined,now,async()=>false)).status,429);
 assert.equal((await referenceHistoryResponse(url(),undefined)).status,503);
 const corrupt=structuredClone(long.body);corrupt.series.detail!.values[0][2]=99;assert.equal(parseReferenceHistory(corrupt),null);
});

test('month ranges clamp month end and archive peg regime changes preserve gaps and source boundaries',async t=>{
 assert.equal(referenceSpan('1M',Date.parse('2026-03-31')).from,'2026-02-28');
 const local=testDatabase();t.after(()=>local.dispose());const db=local.env.DB;
 await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
 const assets=[...pocketAssets,{...pocketAssets[0],code:'GIP'}];
 await importMonth(db,assets,'2011-02',{now,http:async()=>Response.json([
 {base:'USD',quote:'GIP',date:'2011-02-09',rate:.7},
 {base:'USD',quote:'GBP',date:'2011-02-10',rate:.8},
 {base:'USD',quote:'GBP',date:'2011-02-12',rate:.9}
 ])});
 const result=await archivedSeries(db,'USD','GIP','Max',now);assert.ok(parseReferenceHistory(result.body));
 const detail=result.body.series.detail!;assert.deepEqual(detail.values.map(v=>v[1]),[.7,.8,null,.9]);
 assert.notEqual(detail.values[0][2],detail.values[1][2]);
 assert.equal(historySummary(result.body.series).delta,null);
});
