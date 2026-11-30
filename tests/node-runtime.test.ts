import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RateRuntime } from '../src/lib/server/node/runtime.ts';
import { readPublishedRates } from '../src/lib/server/rates.ts';

test('the standalone collector persists before reads and keeps provider budgets and revisions after restart', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'noat-runtime-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const requests: string[] = [];
  globalThis.fetch = async input => {
    const url = new URL(String(input)); requests.push(url.pathname + url.search);
    const today = new Date().toISOString().slice(0, 10);
    return Response.json([{ base: 'USD', quote: 'USD', date: today, rate: 1 },
      { base: 'USD', quote: 'GBP', date: today, rate: .8 }, { base: 'USD', quote: 'EUR', date: today, rate: .9 }]);
  };
  const path = join(folder, 'rates.sqlite');
  let runtime = new RateRuntime({ NOAT_DISABLE_INGEST: 'true' }, path);
  try {
    assert.equal(await readPublishedRates(runtime.db), null);
    await runtime.tick();
    const saved = await readPublishedRates(runtime.db);
    assert.equal(saved?.snapshot.quotes.GBP.usdRate, .8);
    assert.equal(saved?.snapshot.dataKind, 'market');
    const revision = saved!.snapshot.revision;
    assert.equal(requests.filter(url => url.endsWith('?base=USD')).length, 1);
    await runtime.stop();
    runtime = new RateRuntime({ NOAT_DISABLE_INGEST: 'true' }, path);
    await runtime.tick();
    assert.equal((await readPublishedRates(runtime.db))?.snapshot.revision, revision);
    assert.equal(requests.filter(url => url.endsWith('?base=USD')).length, 1, 'restart must not spend the daily provider budget again');
  } finally { await runtime.stop(); }
});

test('slow archive maintenance does not hold up an available rate publication or the following minute', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'noat-runtime-maintenance-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  let release!: () => void;
  const held = new Promise<void>(resolve => release = resolve);
  let archiveStarted = false;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    if (url.searchParams.has('from')) { archiveStarted = true; await held; return Response.json([]); }
    const date = new Date().toISOString().slice(0, 10);
    return Response.json([{ base: 'USD', quote: 'USD', date, rate: 1 }, { base: 'USD', quote: 'GBP', date, rate: .8 }, { base: 'USD', quote: 'EUR', date, rate: .9 }]);
  };
  const runtime = new RateRuntime({ NOAT_DISABLE_INGEST: 'true' }, join(folder, 'rates.sqlite'));
  let deadline: ReturnType<typeof setTimeout>;
  try {
    await Promise.race([runtime.tick(), new Promise((_, reject) => deadline = setTimeout(() => reject(new Error('Publication waited for archive')), 1000))]);
    clearTimeout(deadline!);
    assert.equal((await readPublishedRates(runtime.db))?.snapshot.quotes.GBP.usdRate, .8);
    for (let i = 0; i < 20 && !archiveStarted; i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(archiveStarted, true);
    await Promise.race([runtime.tick(), new Promise((_, reject) => deadline = setTimeout(() => reject(new Error('Next minute waited for archive')), 1000))]);
  } finally { clearTimeout(deadline!); release(); await runtime.stop(); }
});
