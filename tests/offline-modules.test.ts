import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import assert from 'node:assert/strict';
import test from 'node:test';
import { dependencies, partitionOfflineAssets, publicAssetPath, type BuildManifest } from '../scripts/build/offline-modules.ts';

const node = (number: number) => `.svelte-kit/generated/client-optimized/nodes/${number}.js`;
const app = '.svelte-kit/generated/client-optimized/app.js';
const manifest: BuildManifest = {
  [app]: { file: '_app/immutable/app.js', imports: ['shared'], dynamicImports: [node(0), node(1), node(2), node(3)] },
  [node(0)]: { file: '_app/immutable/layout.js', imports: ['shared'] },
  [node(1)]: { file: '_app/immutable/error.js', imports: ['shared'] },
  [node(2)]: { file: '_app/immutable/converter.js', imports: ['shared'], dynamicImports: ['panels', 'chart'], css: ['_app/immutable/converter.css'] },
  [node(3)]: { file: '_app/immutable/indices.js', imports: ['shared'], dynamicImports: ['chart', 'indices-chart'], css: ['_app/immutable/indices.css'] },
  shared: { file: '_app/immutable/shared.js' },
  panels: { file: '_app/immutable/panels.js', dynamicImports: ['scanner'] },
  scanner: { file: '_app/immutable/scanner.js', assets: ['_app/immutable/scanner-worker.js'] },
  chart: { file: '_app/immutable/time-series.js' },
  'indices-chart': { file: '_app/immutable/indices-chart.js' }
};
const sources = { [node(2)]: 'export { default } from "../../../../src/routes/+page.svelte"', [node(3)]: 'export { default } from "../../../../src/routes/indices/+page.svelte"' };
const entries = [...new Set(Object.values(manifest).flatMap(entry => [entry.file, ...entry.css ?? [], ...entry.assets ?? []]))]
  .map(url => ({ url: `client/${url}`, revision: 'build-a', size: 100 }));
entries.push({ url: 'prerendered/pages/index.html', revision: 'root-a', size: 100 }, { url: 'prerendered/pages/indices.html', revision: 'indices-a', size: 100 }, { url: 'client/fonts/dm-sans.woff2', revision: 'font-a', size: 100 });

test('module code is excluded from initial offline install while every lazy converter feature remains', () => {
  const result = partitionOfflineAssets(manifest, sources, entries);
  const base = result.manifest.map(entry => entry.url);
  for (const file of ['/', '/_app/immutable/panels.js', '/_app/immutable/scanner.js', '/_app/immutable/scanner-worker.js', '/_app/immutable/time-series.js', '/fonts/dm-sans.woff2']) assert(base.includes(file));
  for (const file of ['/indices', '/_app/immutable/indices.js', '/_app/immutable/indices.css', '/_app/immutable/indices-chart.js']) assert(!base.includes(file));
  assert.deepEqual(result.modules[0].optional, ['/_app/immutable/indices-chart.js', '/_app/immutable/indices.css', '/_app/immutable/indices.js']);
  assert(result.modules[0].assets.includes('/_app/immutable/time-series.js'));
  assert(result.modules[0].assets.includes('/indices'));
  assert(!result.modules[0].assets.some(path => path.includes('/api/') || path.includes('panels')));
});

test('module revision includes shell and dependency revisions and missing shells fail the build', () => {
  const first = partitionOfflineAssets(manifest, sources, entries).modules[0].revision;
  const updated = entries.map(entry => ({ ...entry, revision: entry.url.endsWith('indices.html') ? 'indices-b' : entry.revision }));
  assert.notEqual(partitionOfflineAssets(manifest, sources, updated).modules[0].revision, first);
  assert.throws(() => partitionOfflineAssets(manifest, sources, entries.filter(entry => !entry.url.endsWith('indices.html'))), /prerendered shell/);
  assert.throws(() => dependencies(manifest, ['missing']), /Missing offline build dependency/);
  assert.equal(publicAssetPath('/manifest.webmanifest'), '/manifest.webmanifest');
  assert.equal(publicAssetPath('prerendered/pages/indices/index.html'), '/indices');
});

async function harness() {
  const listeners = new Map<string, (event: any) => void>();
  const data = new Map<string, Map<string, Response>>();
  const key = (request: string | Request) => typeof request === 'string' ? request : request.url;
  const caches = {
    async keys() { return [...data.keys()]; },
    async delete(name: string) { return data.delete(name); },
    async open(name: string) {
      if (!data.has(name)) data.set(name, new Map());
      const values = data.get(name)!;
      return {
        async match(request: string | Request) { return values.get(key(request))?.clone(); },
        async put(request: string | Request, response: Response) { values.set(key(request), response.clone()); }
      };
    },
    async match(request: string | Request) {
      for (const values of data.values()) if (values.has(key(request))) return values.get(key(request))!.clone();
      return undefined;
    }
  };
  const requests: string[] = [];
  const offlineModule = partitionOfflineAssets(manifest, sources, entries).modules[0];
  const script = (await readFile(new URL('../scripts/build/module-worker.js', import.meta.url), 'utf8')).replace('__NOAT_MODULE_MANIFESTS__', JSON.stringify([offlineModule]));
  let fail = false;
  runInNewContext(script, {
    self: { location: { origin: 'https://noat.test' }, addEventListener: (type: string, listener: (event: any) => void) => listeners.set(type, listener) },
    caches, Request, Response, URL, Map,
    fetch: async (request: Request) => { requests.push(request.url); if (fail) throw new Error('offline'); return new Response('asset'); }
  });
  const send = async (type: string, path = '/indices', module = 'indices') => {
    let work: Promise<unknown> | undefined, reply: { ready: boolean } | undefined;
    listeners.get('message')!({ data: { type, module, pathname: path }, source: { url: 'https://noat.test/' }, ports: [{ postMessage: (value: { ready: boolean }) => reply = value }], waitUntil: (value: Promise<unknown>) => work = value });
    await work;
    return reply;
  };
  return { listeners, data, requests, send, setOffline() { fail = true; }, offlineModule };
}

test('offline worker only downloads known assets after the matching module was visited', async () => {
  const worker = await harness();
  await worker.send('NOAT_CACHE_MODULE', '/');
  await worker.send('NOAT_CACHE_MODULE', '/indices', 'https://evil.test');
  assert.equal(worker.requests.length, 0);
  assert.equal((await worker.send('NOAT_MODULE_STATUS'))?.ready, false);
  assert.equal((await worker.send('NOAT_CACHE_MODULE'))?.ready, true);
  assert.deepEqual(worker.requests.sort(), worker.offlineModule.assets.map(path => `https://noat.test${path}`).sort());
  const count = worker.requests.length;
  await worker.send('NOAT_CACHE_MODULE');
  assert.equal(worker.requests.length, count, 'already saved modules must not be downloaded again');
  worker.setOffline();
  let response: Promise<Response> | undefined;
  worker.listeners.get('fetch')!({ request: { url: 'https://noat.test/indices?period=5Y', method: 'GET', mode: 'navigate' }, respondWith: (work: Promise<Response>) => response = work });
  assert.equal(await (await response!)?.text(), 'asset');
  for (const path of ['/api/indices/history', '/api/preferences', '/auth/callback', '/_app/immutable/time-series.js']) {
    worker.listeners.get('fetch')!({ request: { url: `https://noat.test${path}`, method: 'GET', mode: 'cors' }, respondWith() { assert.fail(`Worker intercepted ${path}`); } });
  }
});

test('a failed module download is never reported as available offline', async () => {
  const worker = await harness();
  worker.setOffline();
  assert.equal((await worker.send('NOAT_CACHE_MODULE'))?.ready, false);
  assert.equal((await worker.send('NOAT_MODULE_STATUS'))?.ready, false);
});

test('service-worker updates only refresh modules previously saved and keep the old worker on download failure', async () => {
  const worker = await harness();
  let work: Promise<unknown> | undefined;
  const event = { waitUntil(value: Promise<unknown>) { work = value; } };
  worker.listeners.get('install')!(event);
  await work;
  assert.equal(worker.requests.length, 0, 'a new converter install must not fetch indices');
  worker.data.set('noat-module-indices-previous', new Map([['https://noat.test/__offline-module__/indices', new Response('previous')]]));
  worker.listeners.get('install')!(event);
  await work;
  assert.equal((await worker.send('NOAT_MODULE_STATUS'))?.ready, true);
  worker.listeners.get('activate')!(event);
  await work;
  assert(!worker.data.has('noat-module-indices-previous'));

  const interrupted = await harness();
  interrupted.data.set('noat-module-indices-previous', new Map([['https://noat.test/__offline-module__/indices', new Response('previous')]]));
  interrupted.setOffline();
  interrupted.listeners.get('install')!(event);
  await assert.rejects(work!, /offline/);
  assert(interrupted.data.has('noat-module-indices-previous'), 'failed install must retain the previous complete module');
});
