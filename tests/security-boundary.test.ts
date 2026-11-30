import test from 'node:test';
import assert from 'node:assert/strict';
import { guardRequest, requestScope } from '../src/lib/server/request-policy.ts';
import { publicApiMethods } from '../src/lib/server/api-request.ts';
import { secureResponse } from '../src/lib/server/security-headers.js';

test('API aliases, unknown routes and unsupported methods cannot bypass admission', async () => {
  let work = 0;
  const allow = () => { work++; return false; };
  for (const path of ['/api/rates/%6catest', '/%61pi/catalog', '/api/%61ccount', '/api/%256catest', '/api/rates/%FF', '/api//rates/latest']) {
    assert.equal((await guardRequest(new Request('https://noat.test' + path), 'test', allow))?.status, 400, path);
  }
  assert.equal((await guardRequest(new Request('https://noat.test/api/unknown'), 'test', allow))?.status, 404);
  assert.equal((await guardRequest(new Request('https://noat.test/api/rates/latest', { method: 'POST' }), 'test', allow))?.status, 405);
  assert.equal(work, 0);
  for (const path of Object.keys(publicApiMethods)) {
    assert.ok(requestScope(path), path);
    assert.equal((await guardRequest(new Request('https://noat.test' + path), 'test', allow))?.status, 429, path);
  }
  assert.equal(work, Object.keys(publicApiMethods).length);
});

test('security headers cover errors, private data and static policy without changing bodies or cache policy', async () => {
  const response = secureResponse(Response.json({ error: 'No session' }, { status: 401, headers: { 'Cache-Control': 'private, no-store' } }));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(response.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
  assert.deepEqual(await response.json(), { error: 'No session' });
});
