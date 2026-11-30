import type { RateDatabase } from '../src/lib/server/database.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase } from './helpers/database.ts';
import { archiveCodes, fetchMonth, importMonth, packMonth } from '../src/lib/server/reference-archive.ts';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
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
