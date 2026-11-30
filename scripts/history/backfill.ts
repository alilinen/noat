import { SqliteDatabase } from '../../src/lib/server/node/database.ts';
import { dirname, join } from 'node:path';
import { archiveStart, importMonth, monthAfter } from '../../src/lib/server/reference-archive.ts';
import { setTimeout as sleep } from 'node:timers/promises';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import evidence from '../../data/provider-catalog.json' with { type: 'json' };
import { archiveCodes } from '../../src/lib/server/reference-archive.ts';
import { isDate } from '../../src/lib/domain/rates.ts';
import { readCatalog } from '../../src/lib/server/rates.ts';

// Resumable import into this installation's database. Provider retries are bounded.
const args = process.argv.slice(2);
const value = (key: string, fallback: string) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
if (args.some(arg => arg.startsWith('--') && !['--from','--to','--limit','--force'].includes(arg))) throw new Error('Unknown backfill option');
const from = value('--from', archiveStart), to = value('--to', new Date().toISOString().slice(0, 7));
if (![from,to].every(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m)) || from < archiveStart || from > to || to > new Date().toISOString().slice(0, 7)) throw new Error('Invalid month span');
const limit = Number(value('--limit', '1000'));
if (!Number.isInteger(limit) || limit < 1 || limit > 1000) throw new Error('Invalid month limit');
const db = new SqliteDatabase(process.env.NOAT_DATABASE_PATH ?? '.data/rates.sqlite');
db.migrate();
const downloads = join(dirname(process.env.NOAT_DATABASE_PATH ?? '.data/rates.sqlite'), 'history-downloads');
try {
  const catalog = await readCatalog(db);
  if (!catalog.length) throw new Error('Refresh the catalog/rates before backfilling');
  const months: string[] = [];
  for (let month = from; month <= to; month = monthAfter(month)) months.push(month);
  let imported = 0, skipped = 0;
  const symbolByCode = new Map(evidence.assets.map(a => [a.code, a.sourceSymbol]));
  const done = new Set((await db.prepare('SELECT month FROM reference_imports').all<{month:string}>()).results.map(r => r.month));
  await mkdir(downloads, { recursive: true });
  let currentYear = '', yearRows: {base:string;quote:string;date:string;rate:number}[] = [];
  async function providerFor(month: string): Promise<typeof fetch> {
    const year = month.slice(0, 4);
    if (year !== currentYear) {
      const quotes = [...new Set(months.filter(m => m.startsWith(year)).flatMap(m => archiveCodes(catalog,m).map(code => symbolByCode.get(code)!)))].sort();
      const path = join(downloads, year+'.json');
      let cached: {quotes:string[];rows:typeof yearRows;fetchedAt:string;to:string} | undefined;
      try { cached = JSON.parse(await readFile(path,'utf8')); } catch { /* First import of this year. */ }
      const until=year===new Date().toISOString().slice(0,4)?new Date().toISOString().slice(0,10):year+'-12-31';
      if (!args.includes('--force') && cached && cached.to===until && JSON.stringify(cached.quotes) === JSON.stringify(quotes)) yearRows = cached.rows;
      else {
        const query = new URLSearchParams({base:'USD',quotes:quotes.join(','),from:year+'-01-01',to:until});
        const retryPath=join(downloads, 'retry.json');
        let response: Response | undefined;
        for(let attempt=0;attempt<8;attempt++) {
          let retryAt=0;try{retryAt=JSON.parse(await readFile(retryPath,'utf8')).retryAt??0;}catch{}
          if(retryAt>Date.now()){console.log(JSON.stringify({waitingForProviderSeconds:Math.ceil((retryAt-Date.now())/1000),year}));await sleep(retryAt-Date.now());}
          response=await fetch('https://api.frankfurter.dev/v2/rates?'+query, {headers:{Accept:'application/x-ndjson'},signal:AbortSignal.timeout(60000)});
          if(response.ok || ![429,500,502,503,504].includes(response.status)) break;
          const header=response.headers.get('Retry-After');const seconds=header&&/^\d+$/.test(header)?Number(header):Number.isFinite(Date.parse(header??''))?Math.max(1,(Date.parse(header!)-Date.now())/1000):60;
          await response.body?.cancel();await writeFile(retryPath,JSON.stringify({retryAt:Date.now()+Math.max(1,seconds)*1000}));
        }
        if(!response) throw new Error('Provider did not respond');
        if (!response.ok) throw new Error(`Year ${year}: Frankfurter HTTP ${response.status}; Retry-After ${response.headers.get('Retry-After') ?? 'unspecified'}. Resume later.`);
        const reader=response.body!.getReader();const decoder=new TextDecoder();let text='',bytes=0;
        while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>20000000){await reader.cancel();throw new Error('Year response exceeded 20 MB');}text+=decoder.decode(part.value,{stream:true});}
        text+=decoder.decode();
        yearRows=text.trimStart().startsWith('[')?JSON.parse(text):text.split('\n').filter(l=>l.trim()).map(l=>JSON.parse(l));
        if(!Array.isArray(yearRows)||yearRows.length>100000||yearRows.some(r=>r.base!=='USD'||!quotes.includes(r.quote)||!isDate(r.date)||r.date>until||typeof r.rate!=='number'||!Number.isFinite(r.rate)||r.rate<=0)) throw new Error('Invalid year response');
        await writeFile(path,JSON.stringify({quotes,to:until,rows:yearRows,fetchedAt:new Date().toISOString()}));
        console.log(JSON.stringify({downloadedYear:year,rows:yearRows.length,bytes}));
      }
      currentYear=year;
    }
    return async input => {
      const request=new URL(String(input)), selected=new Set(request.searchParams.get('quotes')!.split(','));
      return Response.json(yearRows.filter(row=>row.date.slice(0,7)===month&&selected.has(row.quote)));
    };
  }
  for (const month of months.reverse()) {
    if (!args.includes('--force') && done.has(month)) { skipped++; continue; }
    const http = await providerFor(month);
    const result = await importMonth(db, catalog, month, { force: args.includes('--force'), http });
    if (result.status === 'skipped') { skipped++; continue; }
    console.log(JSON.stringify(result));
    if (result.status !== 'imported') { process.exitCode = 2; break; }
    if (++imported >= limit) break;
  }
  const counts = await db.prepare('SELECT (SELECT COUNT(*) FROM reference_imports) AS months,(SELECT COUNT(*) FROM reference_months) AS packs,(SELECT COUNT(*) FROM reference_years) AS years,(SELECT SUM(observations) FROM reference_imports) AS observations').first();
  console.log(JSON.stringify({ imported, skipped, counts }));
} finally { db.close(); }
