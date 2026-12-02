import type { RateDatabase } from '../src/lib/server/database.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase } from './helpers/database.ts';
import { archiveCodes, fetchMonth, importMonth, packMonth } from '../src/lib/server/reference-archive.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import catalogEvidence from '../data/provider-catalog.json' with { type: 'json' };
const now = Date.parse('2026-11-24T21:00:00Z');

test('archive requests use the restricted redirect policy and reject redirects', async () => {
  await assert.rejects(fetchMonth('2026-11', ['GBP'], now, async (_url, options) => {
    assert.equal(options?.redirect, 'manual');
    return new Response(null, { status: 307, headers: { Location: 'https://unexpected.test/' } });
  }), /Frankfurter HTTP 307/);
});

test('month packs reject malformed/conflicting values and keep actual dates and peg regimes', () => {
  assert.equal(archiveCodes([{code:'GIP'}], '2026-11').includes('GIP'), false);
  assert.equal(archiveCodes([{code:'GIP'}], '2011-02').includes('GIP'), true);
  const rows = [{base:'USD',quote:'GBP',date:'2026-10-31',rate:.8},{base:'USD',quote:'GBP',date:'2026-11-02',rate:.81}];
  assert.deepEqual(packMonth(rows,'2026-11',['GBP'],'2026-11-24').get('GBP'), [['2026-11-02',.81]]);
  assert.throws(() => packMonth([...rows,{...rows[1],rate:.9}],'2026-11',['GBP'],'2026-11-24'), /Conflicting/);
  assert.throws(() => packMonth([{...rows[1],rate:0}],'2026-11',['GBP'],'2026-11-24'), /Invalid/);
});

test('Database import is resumable and atomic, maintains annual bundles, preserves data on provider failure', async t => {
  const local = testDatabase();
  t.after(() => local.dispose()); const db = local.env.DB;
  await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
  let calls = 0, rate = .8;
  const http: typeof fetch = async () => {calls++;return Response.json([{base:'USD',quote:'GBP',date:'2026-11-02',rate}]);};
  const first = await importMonth(db,pocketAssets,'2026-11',{now,http}); assert.equal(first.changed,1);
  assert.equal((await importMonth(db,pocketAssets,'2026-11',{now,http})).status,'skipped'); assert.equal(calls,1);
  assert.equal((await importMonth(db,pocketAssets,'2026-11',{now,http,force:true})).changed,0);
  assert.deepEqual(JSON.parse((await db.prepare('SELECT observations_json FROM reference_years WHERE asset_code=? AND year=?').bind('GBP','2026').first<{observations_json:string}>())!.observations_json),[['2026-11-02',.8]]);
  await db.exec("CREATE TRIGGER fail_year BEFORE UPDATE ON reference_years BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  rate=.9;
  await assert.rejects(importMonth(db,pocketAssets,'2026-11',{now,http,force:true}));
  assert.match((await db.prepare('SELECT observations_json FROM reference_months WHERE asset_code=? AND month=?').bind('GBP','2026-11').first<{observations_json:string}>())!.observations_json, /0.8/);
  await db.exec('DROP TRIGGER fail_year');
  assert.equal((await importMonth(db,pocketAssets,'2026-11',{now:now+61000,http,force:true})).changed,1);
  await assert.rejects(importMonth(db,pocketAssets,'2026-10',{now:now+62000,http:async()=>new Response(null,{status:429,headers:{'Retry-After':'3600'}})}), /429/);
  assert.equal((await importMonth(db,pocketAssets,'2026-10',{now:now+63000,http})).status,'busy');
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM reference_imports').first<{n:number}>())!.n,1);
});

test('daily maintenance refreshes recent months once, preserves unchanged rows and skips repeat ticks', async t => {
  const { refreshArchive } = await import('../src/lib/server/reference-archive.ts');
  const local = testDatabase();
  t.after(() => local.dispose()); const db=local.env.DB;
  await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
  let calls=0;
  const http:typeof fetch=async input=>{calls++;const day=new URL(String(input)).searchParams.get('from')!;return Response.json([{base:'USD',quote:'GBP',date:day,rate:.8}]);};
  await refreshArchive(db,pocketAssets,now,http); assert.equal(calls,2);
  await refreshArchive(db,pocketAssets,now+900000,http); assert.equal(calls,2);
  await refreshArchive(db,pocketAssets,now+86400000,http); assert.equal(calls,4);
  assert.equal((await db.prepare('SELECT revision FROM reference_sync').first<{revision:number}>())!.revision,2);
});

test('annual bundles match expanded history while reading only monthly packs, including revisions and removals', async t => {
  const local = testDatabase(); t.after(() => local.dispose()); const db = local.env.DB;
  await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
  for (let m = 1; m <= 12; m++) {
    const month = `2024-${String(m).padStart(2,'0')}`;
    const days = new Date(Date.UTC(2024,m,0)).getUTCDate();
    const values = Array.from({length:days},(_,i) => [`${month}-${String(i+1).padStart(2,'0')}`, .8+i/10000]).reverse();
    await db.prepare('INSERT INTO reference_months VALUES (?,?,?,?,?,?)').bind('GBP',month,'frankfurter-usd-v1',JSON.stringify(values),'seed',new Date(now).toISOString()).run();
  }
  for (const [code,month] of [['GBP','2023-12'],['GBP','2025-01'],['EUR','2024-06']]) {
    await db.prepare('INSERT INTO reference_months VALUES (?,?,?,?,?,?)').bind(code,month,'frankfurter-usd-v1',JSON.stringify([[`${month}-01`,1.2]]),'seed',new Date(now).toISOString()).run();
  }
  const year = () => db.prepare('SELECT observations_json FROM reference_years WHERE asset_code=? AND year=?').bind('GBP','2024').first<{observations_json:string}>();
  const expanded = () => db.prepare(`SELECT json_group_array(json(value)) AS json FROM
    (SELECT j.value FROM reference_months m,json_each(m.observations_json) j
    WHERE m.asset_code='GBP' AND m.month>='2024-01' AND m.month<='2024-12' ORDER BY json_extract(j.value,'$[0]'))`).first<{json:string}>();
  const http: typeof fetch = async () => Response.json([
    {base:'USD',quote:'GBP',date:'2024-06-20',rate:.99},
    {base:'USD',quote:'GBP',date:'2024-06-01',rate:.88},
    {base:'USD',quote:'EUR',date:'2024-06-01',rate:1.2}
  ]);
  const result = await importMonth(db,pocketAssets,'2024-06',{now,http,force:true});
  const values = JSON.parse((await year())!.observations_json);
  assert.equal(values.length,338); // Leap year: 366 - 30 old June dates + 2 revised dates.
  assert.deepEqual(values,JSON.parse((await expanded())!.json));
  assert.deepEqual(values.filter(([date]:[string,number])=>date.startsWith('2024-06')),[['2024-06-01',.88],['2024-06-20',.99]]);
  // This adapter reports records returned, not storage-engine scan/billing metrics.
  // Two hashes and thirteen monthly packs cover both changed currencies' years.
  assert.equal(result.rowsRead,15);
  const removed = await importMonth(db,pocketAssets,'2024-06',{now:now+1,http:async()=>Response.json([{base:'USD',quote:'EUR',date:'2024-06-01',rate:1.2}]),force:true});
  assert.equal(removed.changed,1);
  assert.equal(JSON.parse((await year())!.observations_json).length,336);
  assert.deepEqual(JSON.parse((await year())!.observations_json),JSON.parse((await expanded())!.json));
  assert.equal((await importMonth(db,pocketAssets,'2024-06',{now:now+2,http:async()=>Response.json([{base:'USD',quote:'EUR',date:'2024-06-01',rate:1.2}]),force:true})).rowsRead,2);
});

test('a lease takeover after reading monthly packs cannot publish a stale year or completion marker', async t => {
  const local = testDatabase(); t.after(() => local.dispose()); const db = local.env.DB;
  await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
  const http:typeof fetch=async()=>Response.json([{base:'USD',quote:'GBP',date:'2026-11-02',rate:.8}]);
  await importMonth(db,pocketAssets,'2026-11',{now,http});
  const before = (await db.prepare('SELECT * FROM reference_sync').all()).results;
  let intercepted = false;
  function intercept(statement: ReturnType<typeof db.prepare>): typeof statement {
    const read = statement.all.bind(statement), bind = statement.bind.bind(statement);
    statement.bind = (...values) => intercept(bind(...values));
    statement.all = async <T = Record<string,unknown>>() => {
      const result = await read<T>(); intercepted = true;
      await db.prepare('UPDATE reference_sync SET lease_owner=?,lease_until=? WHERE id=1').bind('replacement-owner',now+240000).run();
      return result;
    };
    return statement;
  }
  const raced: RateDatabase = {
    prepare(sql) {
      const statement = db.prepare(sql);
      return sql.includes('SELECT asset_code,month,observations_json') ? intercept(statement) : statement;
    },
    batch: statements => db.batch(statements), exec: sql => db.exec(sql)
  };
  await assert.rejects(importMonth(raced,pocketAssets,'2026-11',{now:now+1,force:true,http:async()=>Response.json([{base:'USD',quote:'GBP',date:'2026-11-02',rate:.9}])}),/Archive lease lost/);
  assert.equal(intercepted,true);
  for (const table of ['reference_months','reference_years']) assert.deepEqual(JSON.parse((await db.prepare(`SELECT observations_json FROM ${table}`).first<{observations_json:string}>())!.observations_json),[['2026-11-02',.8]]);
  assert.equal((await db.prepare('SELECT fetched_at FROM reference_imports').first<{fetched_at:string}>())!.fetched_at,new Date(now).toISOString());
  const after=(await db.prepare('SELECT * FROM reference_sync').all()).results;
  assert.deepEqual(after,[{...before[0],lease_owner:'replacement-owner',lease_until:now+240000}]);
});

test('a refresh spanning multiple read batches preserves every currency year', async t => {
  const local=testDatabase(); t.after(()=>local.dispose()); const db=local.env.DB;
  await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
  const codes=archiveCodes(catalogEvidence.assets,'2026-11').slice(0,25);
  assert.equal(codes.length,25);
  const symbols=new Map(catalogEvidence.assets.map(asset=>[asset.code,asset.sourceSymbol]));
  const http:typeof fetch=async input=>{
    const date=new URL(String(input)).searchParams.get('from')!;
    return Response.json(codes.map(code=>({base:'USD',quote:symbols.get(code),date,rate:1.25})));
  };
  await importMonth(db,catalogEvidence.assets,'2026-10',{now,http});
  const result=await importMonth(db,catalogEvidence.assets,'2026-11',{now,http});
  assert.equal(result.changed,25); assert.equal(result.rowsRead,25);
  const years=(await db.prepare('SELECT asset_code,observations_json FROM reference_years ORDER BY asset_code').all<{asset_code:string;observations_json:string}>()).results;
  assert.deepEqual(years.map(row=>row.asset_code),codes);
  for(const row of years) assert.deepEqual(JSON.parse(row.observations_json),[['2026-10-01',1.25],['2026-11-01',1.25]]);
});

test('invalid stored month data fails before any archive revision is written',async t=>{
  const local=testDatabase(); t.after(()=>local.dispose()); const db=local.env.DB;
  await db.exec(await readFile(new URL('../migrations/sqlite/0003_reference_archive.sql',import.meta.url),'utf8'));
  await db.prepare('INSERT INTO reference_months VALUES (?,?,?,?,?,?)').bind('GBP','2026-10','frankfurter-usd-v1','[["2026-10-01",-1]]','invalid',new Date(now).toISOString()).run();
  await assert.rejects(importMonth(db,pocketAssets,'2026-11',{now,http:async()=>Response.json([{base:'USD',quote:'GBP',date:'2026-11-02',rate:.8}])}),/Invalid stored archive month/);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM reference_months').first<{n:number}>())!.n,1);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM reference_years').first<{n:number}>())!.n,0);
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM reference_imports').first<{n:number}>())!.n,0);
});
