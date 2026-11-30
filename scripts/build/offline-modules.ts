import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Adapter } from '@sveltejs/kit';

type Chunk = { file: string; src?: string; imports?: string[]; dynamicImports?: string[]; css?: string[]; assets?: string[] };
export type BuildManifest = Record<string, Chunk>;
type Entry = { url: string; revision: string | null; size: number };
export type OfflineModule = { id: string; path: string; assets: string[]; optional: string[]; revision: string };

const modules = [{ id: 'indices', path: '/indices', source: 'src/routes/indices/+page.svelte' }];

export function publicAssetPath(path: string) {
  const asset = path.replace(/^client\//, '').replace(/^prerendered\/pages\//, '').replace(/^\/+/, '');
  if (asset === 'index.html') return '/';
  if (asset.endsWith('/index.html')) return `/${asset.slice(0, -11)}`;
  return `/${asset.replace(/\.html$/, '')}`;
}

/** Follow lazy dependencies too: the converter's unopened panels remain available offline. */
export function dependencies(manifest: BuildManifest, roots: string[], includeRouteNodes = true) {
  const files = new Set<string>(), visited = new Set<string>();
  function visit(key: string) {
    if (visited.has(key)) return;
    visited.add(key);
    const entry = manifest[key];
    if (!entry) throw new Error(`Missing offline build dependency: ${key}`);
    for (const file of [entry.file, ...entry.css ?? [], ...entry.assets ?? []]) files.add(`/${file}`);
    for (const imported of entry.imports ?? []) visit(imported);
    for (const imported of entry.dynamicImports ?? []) {
      // app.js lists every route. Its route dictionary must not pull every page into precache.
      if (includeRouteNodes || !/client-optimized\/nodes\//.test(imported)) visit(imported);
    }
  }
  roots.forEach(visit);
  return files;
}

export function partitionOfflineAssets(manifest: BuildManifest, sources: Record<string, string>, entries: Entry[]) {
  const routeNodes = Object.keys(manifest).filter(key => /client-optimized\/nodes\//.test(key));
  const rootNode = routeNodes.find(key => /["'](?:\.\.\/)*src\/routes\/\+page\.svelte["']/.test(sources[key] ?? ''));
  if (!rootNode) throw new Error('Converter route missing from offline build graph');
  const commonEntries = Object.keys(manifest).filter(key => key.endsWith('/app.js') || key.endsWith('/runtime/client/entry.js'));
  const baseFiles = dependencies(manifest, commonEntries, false);
  const sharedNodes = routeNodes.filter(key => /\/nodes\/[01]\.js$/.test(key));
  for (const file of dependencies(manifest, [...sharedNodes, rootNode])) baseFiles.add(file);
  const built = new Map(entries.map(entry => [publicAssetPath(entry.url), entry]));
  const moduleManifests: OfflineModule[] = [];
  const optional = new Set<string>();
  for (const module of modules) {
    const node = routeNodes.find(key => sources[key]?.includes(module.source));
    // Allows the existing converter to build before a new module is implemented.
    if (!node) continue;
    const extraLayouts = routeNodes.filter(key => sources[key]?.includes(`${module.source.slice(0, -12)}+layout.svelte`));
    const files = dependencies(manifest, [node, ...sharedNodes, ...extraLayouts]);
    for (const file of dependencies(manifest, commonEntries, false)) files.add(file);
    const unique = [...files].filter(file => !baseFiles.has(file)).sort();
    unique.forEach(file => optional.add(file));
    optional.add(module.path);
    const shell = built.get(module.path);
    if (!shell) throw new Error(`${module.path} needs a prerendered shell for offline navigation`);
    const assets = [module.path, ...files].sort();
    if (assets.some(file => !built.has(file))) throw new Error(`Incomplete offline assets for ${module.path}`);
    const revision = createHash('sha256').update(JSON.stringify(assets.map(file => [file, built.get(file)?.revision]))).digest('hex').slice(0, 16);
    moduleManifests.push({ id: module.id, path: module.path, assets, optional: unique, revision });
  }
  return {
    manifest: entries.filter(entry => !optional.has(publicAssetPath(entry.url))).map(entry => ({ ...entry, url: publicAssetPath(entry.url) })),
    modules: moduleManifests
  };
}

/** Workbox transform runs after SvelteKit emits both the route graph and HTML shells. */
export async function modulePrecache(entries: Entry[]) {
  const manifest: BuildManifest = JSON.parse(await readFile(resolve('.svelte-kit/output/client/.vite/manifest.json'), 'utf8'));
  const sources = Object.fromEntries(await Promise.all(Object.keys(manifest).filter(key => /client-optimized\/nodes\//.test(key))
    .map(async key => [key, await readFile(resolve(key), 'utf8')])));
  const result = partitionOfflineAssets(manifest, sources, entries);
  const worker = await readFile(resolve('scripts/build/module-worker.js'), 'utf8');
  await writeFile(resolve('.svelte-kit/output/client/noat-modules-sw.js'), worker.replace('__NOAT_MODULE_MANIFESTS__', JSON.stringify(result.modules)));
  return { manifest: result.manifest, warnings: [] };
}

/** withPwa generates its worker immediately before invoking the wrapped adapter. */
export function withModuleWorker(adapter: Adapter): Adapter {
  return {
    ...adapter,
    async adapt(builder) {
      const path = resolve('.svelte-kit/output/client/sw.js');
      const generated = await readFile(path, 'utf8');
      await writeFile(path, `importScripts('/noat-modules-sw.js');\n${generated}`);
      await adapter.adapt(builder);
    }
  };
}
