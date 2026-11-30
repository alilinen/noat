import test from 'node:test';
import assert from 'node:assert/strict';
import { referenceHistoryResponse } from '../src/lib/server/reference-history.ts';
import { responseCache } from '../src/lib/server/node/response-cache.ts';

test('compatibility history validates before delegated work and reuses concurrent and canonical cached responses', async () => {
  const cache = responseCache();
  let calls = 0;
  const compute = async () => {
    calls++;
    await new Promise(resolve => setTimeout(resolve, 10));
    return Response.json({ saved: true }, { headers: { 'Cache-Control': 'public, max-age=60' } });
  };
  const url = new URL('https://history.test/api/rates/history?base=GBP&target=EUR&range=Max');
  const invalid = new URL(url); invalid.searchParams.set('range', 'invalid');
  assert.equal((await referenceHistoryResponse(invalid, undefined, cache, Date.now(), undefined, compute)).status, 400);
  assert.equal(calls, 0);
  const responses = await Promise.all(Array.from({ length: 10 }, () => referenceHistoryResponse(url, undefined, cache, Date.now(), undefined, compute)));
  for (const response of responses) assert.deepEqual(await response.json(), { saved: true });
  assert.equal(calls, 1);
  url.search = '?range=Max&target=EUR&base=GBP';
  assert.equal((await referenceHistoryResponse(url, undefined, cache, Date.now(), undefined, compute)).status, 200);
  assert.equal(calls, 1);
});
