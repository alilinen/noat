import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RefreshClock, dotFinishMs } from '../src/lib/domain/refresh-countdown.ts';
const at = Date.parse('2026-11-25T12:00:00Z');
const publication = (revision: number, time = at) => ({ revision, generatedAt: new Date(time).toISOString(), dataKind: 'market' as const });

test('the rail follows publication time, waits at zero and never celebrates the first or duplicate snapshot', () => {
  const clock = new RefreshClock();
  clock.sync(publication(1), 'connected', at + 30_000);
  assert.equal(clock.read(at + 30_000).progress, .5);
  assert.equal(clock.read(at + 30_000).finish, null);
  assert.equal(clock.read(at + 61_000).state, 'waiting');
  clock.sync(publication(1), 'connected', at + 61_000);
  assert.equal(clock.read(at + 61_000).finish, null);
  clock.sync(publication(2, at + 62_000), 'connected', at + 62_050);
  assert.equal(clock.read(at + 62_050).finish, 0);
  assert(clock.read(at + 62_050).progress < .001);
  clock.sync(publication(2, at + 62_000), 'connected', at + 63_000);
  assert.equal(clock.read(at + 63_000).finish, 950);
});

test('dot growth starts at the small dot after the finish and reaches full size at the next expected update', () => {
  const clock = new RefreshClock();
  clock.sync(publication(1), 'connected', at);
  clock.sync(publication(2, at + 60_000), 'connected', at + 60_000);
  assert.equal(clock.read(at + 60_000 + dotFinishMs).finish, null);
  assert.equal(clock.read(at + 60_000 + dotFinishMs).dotProgress, 0);
  assert.equal(clock.read(at + 120_000).dotProgress, 1);
});

test('offline freezes the indicator, cancels the finish and reconnecting the same revision does not claim success', () => {
  const clock = new RefreshClock();
  clock.sync(publication(1), 'connected', at);
  clock.sync(publication(1), 'offline', at + 20_000);
  assert.equal(clock.read(at + 50_000).progress, 1 / 3);
  assert.equal(clock.read(at + 50_000).state, 'offline');
  clock.sync(publication(1), 'connected', at + 50_000);
  assert.equal(clock.read(at + 50_000).finish, null);
  assert.equal(clock.read(at + 50_000).seconds, 10);
  clock.sync(publication(2, at + 60_000), 'connected', at + 60_000);
  clock.sync(publication(2, at + 60_000), 'retrying', at + 61_000);
  assert.equal(clock.read(at + 61_000).finish, null);
});

test('stale, fixture, older and hidden publications cannot produce a success animation', () => {
  const clock = new RefreshClock();
  clock.sync({ ...publication(1), dataKind: 'fixture' }, 'connected', at);
  assert.equal(clock.read(at).state, 'connecting');
  clock.sync(publication(1), 'connected', at);
  clock.sync(publication(2), 'connected', at + 120_000);
  assert.equal(clock.read(at + 120_000).finish, null);
  clock.sync(publication(3, at + 180_000), 'connected', at + 180_000, false);
  assert.equal(clock.read(at + 180_000).finish, null);
  clock.sync(publication(2), 'connected', at + 180_000);
  assert.equal(clock.read(at + 180_000).seconds, 60);
  clock.sync(publication(4, at + 240_000), 'connected', at + 240_000);
  clock.hide();
  assert.equal(clock.read(at + 240_001).finish, null);
});
