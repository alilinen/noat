import test from 'node:test';
import assert from 'node:assert/strict';
import { guardRequest } from '../src/lib/server/request-policy.ts';
import { admit } from '../src/lib/server/request-budget.ts';

test('one client cannot spend other clients’ minute allowances', () => {
  for (let client = 0; client < 4; client++) {
    for (let i = 0; i < 300; i++) assert.equal(admit('independent-read-test', `client-${client}`, 300, 1000), true);
    assert.equal(admit('independent-read-test', `client-${client}`, 300, 1000), false);
  }
  assert.equal(admit('independent-read-test', 'new-household-device', 300, 1000), true);
  assert.equal(admit('independent-read-test', 'client-0', 300, 61_001), true);
});

test('history and public reads are admitted before protected work, with independent budgets', async () => {
  const allow = (scope: string, client: string, limit: number) => admit('test:' + scope, client, limit, 1000);
  const request = (path: string) => new Request('https://noat.test' + path);
  for (let i = 0; i < 60; i++) assert.equal(await guardRequest(request('/api/rates/history'), 'alice', allow), null);
  const rejected = (await guardRequest(request('/api/rates/archive'), 'alice', allow))!;
  assert.equal(rejected.status, 429);
  assert.equal(rejected.headers.get('cache-control'), 'no-store');
  assert.equal(rejected.headers.get('retry-after'), '60');
  assert.equal(await guardRequest(request('/api/rates/archive'), 'bob', allow), null);
  assert.equal(await guardRequest(request('/api/rates/bootstrap'), 'alice', allow), null);
});

test('oversized requests and unavailable admission never reach protected work; assets remain available', async () => {
  let checks = 0;
  const unavailable = () => { checks++; throw new Error('Unavailable'); };
  assert.equal(await guardRequest(new Request('https://noat.test/'), 'alice', unavailable), null);
  assert.equal((await guardRequest(new Request('https://noat.test/api/rates/history', { method: 'PUT',
    headers: { 'Content-Length': '16385' }, body: 'x' }), 'alice', unavailable))!.status, 413);
  assert.equal(checks, 0);
  assert.equal((await guardRequest(new Request('https://noat.test/api/rates/history'), 'alice', unavailable))!.status, 503);
  assert.equal(checks, 1);
});
