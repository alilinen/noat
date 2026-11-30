import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { compressPublicResponse } from '../src/lib/server/node/public-compression.ts';

const data = { revision: 1, observations: Array.from({ length: 200 }, (_, i) => [i, 1.234]) };
const reply = () => Response.json(data, { headers: { 'Cache-Control': 'public, max-age=60', 'X-Noat-Transport': 'poll' } });
const request = (encoding = 'br, gzip', path = '/api/rates/bootstrap') => new Request('http://localhost' + path, { headers: { 'Accept-Encoding': encoding } });

test('public JSON compresses losslessly, preserves delivery headers and isolates changing revisions', async () => {
  const responses = await Promise.all(Array.from({ length: 8 }, () => compressPublicResponse(request(), reply())));
  for (const response of responses) {
    assert.equal(response.headers.get('Content-Encoding'), 'gzip');
    assert.equal(response.headers.get('X-Noat-Transport'), 'poll');
    assert.equal(response.headers.get('Vary'), 'Accept-Encoding');
    const body = new Uint8Array(await response.arrayBuffer());
    assert(body.byteLength < JSON.stringify(data).length / 2);
    assert.deepEqual(JSON.parse(gunzipSync(body).toString()), data);
  }
  const next = { ...data, revision: 2 };
  const result = await compressPublicResponse(request(), Response.json(next, { headers: { 'Cache-Control': 'public, max-age=60' } }));
  assert.deepEqual(JSON.parse(gunzipSync(new Uint8Array(await result.arrayBuffer())).toString()), next);
});

test('clients can refuse gzip and intermediary caches distinguish representations', async () => {
  for (const encoding of ['', 'br', 'gzip;q=0, *;q=1', 'gzip;q=garbage']) {
    const response = await compressPublicResponse(request(encoding), reply());
    assert.equal(response.headers.get('Content-Encoding'), null);
    assert.equal(response.headers.get('Vary'), 'Accept-Encoding');
    assert.deepEqual(await response.json(), data);
  }
});

test('private, cookie-bearing, error and already encoded responses bypass compression', async () => {
  for (const [path, headers, status] of [
    ['/api/account', { 'Cache-Control': 'public, max-age=60' }, 200],
    ['/api/rates/bootstrap', { 'Cache-Control': 'private, no-store' }, 200],
    ['/api/rates/bootstrap', { 'Cache-Control': 'public, max-age=60', 'Set-Cookie': 'session=private' }, 200],
    ['/api/rates/bootstrap', { 'Cache-Control': 'public, max-age=60', 'Content-Encoding': 'br' }, 200],
    ['/api/rates/bootstrap', { 'Cache-Control': 'public, max-age=60' }, 503]
  ] as const) {
    const source = Response.json(data, { headers: { ...headers }, status });
    assert.equal(await compressPublicResponse(request('gzip', path), source), source);
  }
});
