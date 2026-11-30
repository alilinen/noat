import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RateRecovery } from '../src/lib/domain/rate-recovery.ts';

const ready = { confirmed: true, connected: true, warnings: false, receipt: 1, real: true };
test('only confirmed delivery announces readiness; normal minute receipts remain quiet', () => {
  const notice = new RateRecovery();
  assert.equal(notice.read({ ...ready, confirmed: false, connected: false, receipt: 0 }), null);
  assert.equal(notice.read(ready), 'Rates up to date');
  assert.equal(notice.read(ready), null);
  assert.equal(notice.read({ ...ready, receipt: 2 }), null);
});
test('offline recovery announces once and a socket without data cannot announce success', () => {
  const notice = new RateRecovery(); notice.read(ready);
  assert.equal(notice.read({ ...ready, confirmed: false, connected: false }), null);
  assert.equal(notice.read({ ...ready, confirmed: false }), null);
  assert.equal(notice.read({ ...ready, receipt: 2 }), 'Rates up to date');
  assert.equal(notice.read({ ...ready, receipt: 3 }), null);
});
test('stale observations are not called fresh, and a later outage recovery is announced', () => {
  const notice = new RateRecovery();
  assert.equal(notice.read({ ...ready, warnings: true }), 'Rates checked · some delayed');
  assert.equal(notice.read({ ...ready, warnings: true, receipt: 2 }), null);
  assert.equal(notice.read({ ...ready, receipt: 3 }), 'Rates up to date');
  notice.read({ ...ready, warnings: true, receipt: 3 });
  assert.equal(notice.read({ ...ready, receipt: 4 }), 'Rates up to date');
});
test('hidden-page receipts and development fixtures do not celebrate', () => {
  const notice = new RateRecovery();
  assert.equal(notice.read({ ...ready, real: false }), null);
  assert.equal(notice.read({ ...ready, receipt: 2 }, false), null);
  assert.equal(notice.read({ ...ready, receipt: 2 }), null);
});
