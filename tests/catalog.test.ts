import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCatalog, pocketAssets } from '../src/lib/domain/catalog.ts';

test('catalog accepts explicit source and history metadata and rejects invalid or duplicate instruments', () => {
  assert.deepEqual(pocketAssets.map(asset => asset.code), ['GBP','USD','EUR','JPY','CAD','AUD']);
  assert.deepEqual(parseCatalog(pocketAssets), pocketAssets);
  const first = pocketAssets[0];
  for (const patch of [{ code: '__proto__' }, { code: 'gbp' }, { symbol: '' }, { type: 'metal' },
    { precision: 100 }, { sources: ['sample'] }, { history: { intraday: 1, reference: true } }]) {
    assert.equal(parseCatalog([{ ...first, ...patch }]), null);
  }
  assert.equal(parseCatalog([first, first]), null);
  assert.deepEqual(parseCatalog([{ ...first, code: 'BTC-BITCOIN' }])?.[0].code, 'BTC-BITCOIN');
});
