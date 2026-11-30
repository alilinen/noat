// Local, repeatable transport comparison. No provider or production database is contacted.
// node scripts/measure-history-packs.ts BASELINE SQLITE STATIC_DIRECTORY OUTPUT_JSON
import { build } from 'vite';
import { chromium } from '@playwright/test';
import { createServer } from 'node:http';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve,join,extname } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { SqliteDatabase } from '../src/lib/server/node/database.ts';
import { responseCache } from '../src/lib/server/node/response-cache.ts';
import { reusablePacksResponse } from '../src/lib/server/reusable-packs.ts';
import { parseReferenceHistory,parsePreviews } from '../src/lib/domain/history.ts';
const [baseline,database,staticDirectory,output='/tmp/noat-history-packs-comparison.json']=process.argv.slice(2);
if(!baseline||!database||!staticDirectory)throw new Error('Provide baseline checkout, independent SQLite snapshot and exported packs');
const before=await import(pathToFileURL(resolve(baseline,'src/lib/server/archive-packs.ts')).href);
const folder=await mkdtemp(join(tmpdir(),'noat-history-probes-'));
for(const [name,root]of [['before',resolve(baseline)],['after',resolve('.')]]){
 const entry=join(folder,name+'.ts');await writeFile(entry,`export { fetchPackedHistory as load } from ${JSON.stringify(root+'/src/lib/stores/history-compute.ts')};`);
 await build({configFile:false,base:`/${name}/`,logLevel:'silent',worker:{format:'es'},build:{outDir:join(folder,name),lib:{entry,formats:['es'],fileName:()=> 'probe.js'}}});
}
const db=new SqliteDatabase(resolve(database));
let queries=0,rows=0,wireBytes=0,requests=0,apiRequests=0;
const measuredDatabase=()=>({prepare(sql:string){const wrap=(stmt:any):any=>({bind:(...args:any[])=>wrap(stmt.bind(...args)),first:async(...args:any[])=>{queries++;const value=await stmt.first(...args);rows+=value?1:0;return value;},all:async()=>{queries++;const value=await stmt.all();rows+=value.meta.rows_read;return value;},run:async()=>{queries++;return stmt.run();}});return wrap(db.prepare(sql));},batch:db.batch.bind(db),exec:db.exec.bind(db)});
let measured=measuredDatabase();
let cache=responseCache(32*1024*1024,1024);
const now=Date.now();
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url!,'http://127.0.0.1');let body:Buffer,content='application/json',status=200,control='no-store';
  if(url.pathname.startsWith('/api/')){
   requests++;apiRequests++;
   const response=url.pathname==='/api/rates/packs'?await reusablePacksResponse(url,measured,cache,now):await before.archivePacksResponse(url,measured,cache,now);
   status=response.status;control=response.headers.get('cache-control')??control;body=Buffer.from(await response.arrayBuffer());
  }else if(url.pathname.startsWith('/history/v2/')){
   requests++;body=await readFile(join(resolve(staticDirectory),url.pathname.slice('/history/v2/'.length)));control=url.pathname.endsWith('/index.json')?'public, max-age=3600':'public, max-age=31536000, immutable';
  }else if(url.pathname==='/'||url.pathname.endsWith('/test')){
   body=Buffer.from('<!doctype html><meta name="viewport" content="width=device-width"><title>Noat history measurement</title>');content='text/html';
  }else{
   const file=resolve(folder,'.'+url.pathname);if(!file.startsWith(folder+'/'))throw new Error('Invalid file');body=await readFile(file);content=extname(file)==='.js'?'text/javascript':'application/octet-stream';
  }
  if(req.headers['accept-encoding']?.includes('gzip')){body=gzipSync(body,{level:6});res.setHeader('Content-Encoding','gzip');}
  if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/history/'))wireBytes+=body.length;
  res.writeHead(status,{'Content-Type':content,'Content-Length':body.length,'Cache-Control':control});res.end(body);
 }catch{res.writeHead(404,{'Content-Type':'application/json'});res.end('{}');}
});
await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin=`http://127.0.0.1:${(server.address() as any).port}`;
const browser=await chromium.launch({executablePath:process.env.CHROME_EXECUTABLE});
const samples:any[]=[];
const scenarios=[
 {name:'7D first visit',request:'/api/rates/previews?base=GBP&symbols=EUR,USD,JPY,CAD,CHF,AUD,CNY,INR&range=7D'},
 {name:'5Y first open',request:'/api/rates/previews?base=GBP&symbols=EUR,USD,JPY,CAD,CHF,AUD,CNY,INR&range=5Y'},
 {name:'5Y change base',request:'/api/rates/previews?base=EUR&symbols=GBP,USD,JPY,CAD,CHF,AUD,CNY,INR&range=5Y'},
 {name:'5Y add currency',request:'/api/rates/previews?base=EUR&symbols=GBP,USD,JPY,CAD,CHF,AUD,CNY,INR,NZD&range=5Y'},
 {name:'Max detailed chart',request:'/api/rates/history?base=GBP&target=EUR&range=Max'}
];
try{
 for(let run=1;run<=3;run++)for(const name of run%2?['before','after']:['after','before']){
  measured=measuredDatabase();cache=responseCache(32*1024*1024,1024);
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,deviceScaleFactor:2});
  const page=await context.newPage(),cdp=await context.newCDPSession(page);
  await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750});
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await page.goto(origin+'/'+name+'/test');
  for(const scenario of scenarios){
   queries=0;rows=0;wireBytes=0;requests=0;apiRequests=0;
   const result=await page.evaluate(async({name,request})=>{const file=`/${name}/probe.js`,start=performance.now(),api=await import(file),data=await api.load(request);return {ms:performance.now()-start,data};},{name,request:scenario.request});
   const parsed=scenario.request.includes('previews')?parsePreviews(result.data):parseReferenceHistory(result.data);if(!parsed)throw new Error('Invalid benchmark chart');
   samples.push({version:name,run,scenario:scenario.name,ms:result.ms,queries,logicalRows:rows,wireBytes,requests,apiRequests});
   console.log(`${name} ${run} ${scenario.name}: ${result.ms.toFixed(0)}ms, ${rows} rows, ${wireBytes} bytes, ${apiRequests} API requests`);
  }
  await context.close();
 }
 await writeFile(output,JSON.stringify({browser:browser.version(),latencyMs:150,downloadBytesPerSecond:200000,cpuSlowdown:4,at:new Date(now).toISOString(),samples,
  limitations:['Local production-compiled transport and history computation, not a real phone or deployed CDN.','Logical rows are measured; a managed database can meter additional index work.','Cache begins empty for each visit; scenarios then run in the displayed order.','Page CPU throttling may not throttle dedicated-worker execution equally.','Server response sizes include gzip; browser HTTP cache hits transfer no bytes.']},null,2));
}finally{await browser.close();await new Promise<void>(resolve=>server.close(()=>resolve()));db.close();}
