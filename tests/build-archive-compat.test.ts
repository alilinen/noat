import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { Readable } from 'node:stream';
import vm from 'node:vm';

// NFT uses this build-only helper. Exercise its patched archive calls against
// the installed tar package so a future dependency update cannot silently undo
// the tar 8 stream/callback compatibility fix.
const require = createRequire(import.meta.url);
const nftRequire = createRequire(require.resolve('@vercel/nft'));
const helperRoot = dirname(nftRequire.resolve('@mapbox/node-pre-gyp/package.json'));
const helperRequire = createRequire(join(helperRoot, 'package.json'));
const tar = helperRequire('tar');
const quiet = { info() {}, log() {}, warn() {}, error() {}, verbose() {} };

function command(name: string, settings: Record<string, unknown>, fetch?: () => Promise<unknown>, s3Body?: Buffer) {
  const filename = join(helperRoot, 'lib', name + '.js');
  const originalRequire = createRequire(filename);
  const module = { exports: {} };
  const scopedRequire = (id: string) => {
    if (id === './util/log.js') return quiet;
    if (id === './util/versioning.js') return { evaluate: () => settings };
    if (id === './util/napi.js') return { get_napi_build_version_from_command_args: () => undefined };
    if (id === 'node-fetch' && fetch) return fetch;
    if (id === './util/s3_setup.js' && s3Body) return {
      detect: () => ({ bucket: 'fixture', prefix: '' }),
      get_s3: () => ({ getObject: (_: unknown, callback: Function) => callback(null, { Body: s3Body }) })
    };
    return originalRequire(id);
  };
  const context = vm.createContext({
    module, exports: module.exports, require: scopedRequire, __dirname: dirname(filename),
    console: quiet,
    process: { version: process.version, nextTick: process.nextTick, env: s3Body ? {
      AWS_ACCESS_KEY_ID: 'test-fixture', AWS_SECRET_ACCESS_KEY: 'test-fixture'
    } : {} }
  });
  new vm.Script(readFileSync(filename, 'utf8'), { filename }).runInContext(context);
  return module.exports as (gyp: unknown, args: string[], callback: (error?: Error) => void) => void;
}

async function invoke(fn: ReturnType<typeof command>, onComplete?: () => Promise<void>) {
  let calls = 0;
  const error = await new Promise<Error | undefined>((resolve, reject) => {
    fn({ package_json: { name: 'noat-build-fixture' }, opts: {}, todo: [] }, [], err => {
      calls++;
      Promise.resolve(onComplete?.()).then(() => resolve(err), reject);
    });
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1, 'completion callback must run exactly once');
  return error;
}

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await mkdtemp(join(tmpdir(), 'noat-build-archive-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'source', 'binding'), archive = join(root, 'binding.tar.gz');
  await mkdir(source, { recursive: true });
  const content = Buffer.alloc(128 * 1024, 'a');
  await writeFile(join(source, 'fixture.node'), content);
  return { root, source, archive, content };
}

test('build helper packages and installs a local archive with tar 8', { timeout: 5000 }, async t => {
  const f = await fixture(t);
  const packed = await invoke(command('package', {
    module_path: f.source, module_name: 'fixture', staged_tarball: f.archive
  }), async () => assert.ok((await readFile(f.archive)).length > 0));
  assert.equal(packed, undefined);
  const target = join(f.root, 'local');
  const installed = await invoke(command('install', {
    module_path: target, module_name: 'fixture', hosted_tarball: 'file://' + f.archive
  }), async () => assert.deepEqual(await readFile(join(target, 'fixture.node')), f.content));
  assert.equal(installed, undefined);
});

test('build helper finishes HTTP and authenticated stream extraction before reporting success', { timeout: 5000 }, async t => {
  const f = await fixture(t);
  await tar.create({ cwd: dirname(f.source), file: f.archive, gzip: true }, ['binding']);
  const body = await readFile(f.archive);
  for (const authenticated of [false, true]) {
    const target = join(f.root, authenticated ? 'authenticated' : 'http');
    const fetch = async () => authenticated
      ? { ok: false, status: 403 }
      : { ok: true, body: Readable.from([body.subarray(0, 30), body.subarray(30)]) };
    const error = await invoke(command('install', {
      module_path: target, module_name: 'fixture', hosted_tarball: 'https://fixture.invalid/binding.tar.gz', package_name: 'binding.tar.gz'
    }, fetch, authenticated ? body : undefined), async () => {
      assert.deepEqual(await readFile(join(target, 'fixture.node')), f.content);
    });
    assert.equal(error, undefined);
  }
});

test('build helper reports malformed archive errors exactly once', { timeout: 5000 }, async t => {
  const f = await fixture(t);
  await writeFile(f.archive, 'not a tar archive');
  for (const remote of [false, true]) {
    const error = await invoke(command('install', {
      module_path: join(f.root, remote ? 'bad-http' : 'bad-local'), module_name: 'fixture',
      hosted_tarball: remote ? 'https://fixture.invalid/binding.tar.gz' : 'file://' + f.archive
    }, remote ? async () => ({ ok: true, body: Readable.from(['not a tar archive']) }) : undefined));
    assert.ok(error, 'malformed archives must fail');
  }
});
