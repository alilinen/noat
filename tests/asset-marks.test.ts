import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import provider from '../data/provider-catalog.json' with { type: 'json' };
import identities from '../src/lib/domain/asset-identities.json' with { type: 'json' };
import marks from '../static/licenses/asset-marks.json' with { type: 'json' };

test('each verified catalog entry has its presentation metadata and the corresponding licensed local mark', () => {
  assert.deepEqual(identities, provider.assets.map(asset => [asset.code, asset.name, asset.group, asset.minorUnits]));
  assert.deepEqual(Object.keys(marks).sort(), provider.assets.map(asset => asset.code).sort());
  for (const [code, mark] of Object.entries(marks)) {
    assert.equal(mark.file, `flags/${code}.svg`);
    const file = readFileSync(new URL(`../static/${mark.file}`, import.meta.url));
    assert.equal(createHash('sha256').update(file).digest('hex'), mark.sha256);
  }
});
