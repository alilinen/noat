import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pocketAssets } from '../src/lib/domain/catalog.ts';
import { restoreDevice, parsePreferences } from '../src/lib/domain/preferences.ts';

test('an empty device starts at one with USD and EUR bases and the five comparison currencies', () => {
  const setup = restoreDevice(null, null, null, pocketAssets);
  assert.equal(setup.home, 'USD');
  assert.equal(setup.raw, '1');
  assert.deepEqual(setup.bases, ['USD', 'EUR']);
  assert.deepEqual(setup.codes, ['USD', 'EUR', 'JPY', 'GBP', 'CNY']);
});

test('returning setups keep explicit and formerly implicit defaults and working amounts', () => {
  const prefs = { v: 2, home: 'GBP', codes: ['USD', 'EUR'] };
  const settings = { bases: ['GBP', 'USD', 'EUR'], amounts: { GBP: '10', EUR: '1' } };
  const setup = restoreDevice(prefs, settings, { code: 'GBP', raw: '42.5', baseEdits: { GBP: '42.5' } }, pocketAssets);
  assert.deepEqual(setup.amounts, { GBP: '10', EUR: '1', USD: '100' });
  assert.equal(setup.raw, '42.5');
  const current = restoreDevice(prefs, { defaultsVersion: 1, bases: ['GBP', 'USD'], amounts: {} }, null, pocketAssets);
  assert.equal(current.raw, '1');
  assert.deepEqual(current.amounts, {});
});

test('a v1 setup keeps its visible rows, chosen bases, defaults and last working edit', () => {
  const setup = restoreDevice({ v: 1, home: 'GBP', codes: ['USD', 'GBP', 'JPY'] },
    { theme: 'signal', bases: ['JPY', 'GBP'], amounts: { GBP: '12' } }, { code: 'GBP', raw: '7.50' }, pocketAssets);
  assert.deepEqual(setup.codes, ['USD', 'JPY']);
  assert.deepEqual(setup.bases, ['JPY', 'GBP']);
  assert.equal(setup.home, 'GBP');
  assert.equal(setup.theme, 'signal');
  assert.equal(setup.amounts.GBP, '12');
  assert.equal(setup.baseEdits.GBP, '7.50');
  assert.equal(setup.raw, '7.50');
});

test('public v2 preferences accept an empty list or the active base and reject unknown fields, versions, duplicates and unknown assets', () => {
  for (const codes of [[], ['GBP'], ['EUR', 'GBP']]) {
    const setup = { v: 2, home: 'GBP', codes };
    assert.deepEqual(parsePreferences(setup, pocketAssets), setup);
  }
  for (const input of [{ v: 3, home: 'GBP', codes: [] }, { v: 2, home: 'GBP', codes: ['GBP', 'GBP'] },
    { v: 2, home: 'ZZZ', codes: [] }, { v: 2, home: 'GBP', codes: ['ZZZ'] }, { v: 1, home: 'GBP', codes: [] },
    { v: 2, home: 'GBP', codes: [], amount: '42' }]) assert.equal(parsePreferences(input, pocketAssets), null);
});

test('an unchanged amount on an older device follows later starting-amount changes', () => {
  const setup = restoreDevice({ v: 1, home: 'GBP', codes: ['GBP'] }, { amounts: { GBP: '12' } }, { code: 'GBP', raw: '12' }, pocketAssets);
  assert.deepEqual(setup.baseEdits, {});
});

test('chart amount mode is a device-only boolean and older saves default to unit amounts', () => {
  for (const value of [undefined, false, 'true', 1, null]) {
    assert.equal(restoreDevice(null, { chartUseAmount: value }, null, pocketAssets).chartUseAmount, false);
  }
  assert.equal(restoreDevice(null, { chartUseAmount: true }, null, pocketAssets).chartUseAmount, true);
  assert.equal(parsePreferences({ v: 2, home: 'GBP', codes: [], chartUseAmount: true }, pocketAssets), null);
});

test('display options restore safely for old and invalid saves', () => {
  const restore = (settings: unknown) => restoreDevice(null, settings, null, pocketAssets);
  assert.equal(restore(null).decimals, 2);
  assert.equal(restore(null).previewRange, '24H');
  assert.equal(restore({ decimals: 4, previewRange: '5Y' }).decimals, 4);
  assert.equal(restore({ decimals: 3, previewRange: '1M' }).previewRange, '1M');
  assert.equal(restore({ decimals: 100, previewRange: '48H' }).decimals, 2);
  assert.equal(restore({ decimals: 100, previewRange: '48H' }).previewRange, '24H');
  assert.equal(restore(null).defaultModule, 'converter');
  assert.equal(restore({ defaultModule: 'unknown' }).defaultModule, 'converter');
  assert.equal(restore({ defaultModule: 'indices' }).defaultModule, 'indices');
  assert.equal(parsePreferences({ v: 2, home: 'GBP', codes: [], defaultModule: 'indices' }, pocketAssets), null);
});

test('countdown preference defaults and migrates to Top rail, while the dot choice stays device-local', () => {
  for (const countdownStyle of [undefined, null, 'unknown', 1, 'rail']) {
    assert.equal(restoreDevice(null, { countdownStyle }, null, pocketAssets).countdownStyle, 'rail');
  }
  assert.equal(restoreDevice(null, { countdownStyle: 'dots' }, null, pocketAssets).countdownStyle, 'dots');
  assert.equal(parsePreferences({ v: 2, home: 'GBP', codes: [], countdownStyle: 'dots' }, pocketAssets), null);
});
