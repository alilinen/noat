/* Imported by the generated worker. Only build-owned public modules are eligible. */
(() => {
  const modules = __NOAT_MODULE_MANIFESTS__;
  const pending = new Map();
  const origin = self.location.origin;
  const prefix = module => `noat-module-${module.id}-`;
  const cacheName = module => `${prefix(module)}${module.revision}`;
  const completePath = module => `${origin}/__offline-module__/${module.id}`;

  async function complete(module) {
    const cache = await caches.open(cacheName(module));
    return !!await cache.match(completePath(module));
  }
  function save(module) {
    if (pending.has(module.id)) return pending.get(module.id);
    const work = (async () => {
      if (await complete(module)) return true;
      const target = await caches.open(cacheName(module));
      // Bounded concurrency avoids competing with the page's usable-first requests.
      const queue = [...module.assets];
      async function copy() {
        while (queue.length) {
          const path = queue.shift();
          const request = new Request(`${origin}${path}`, { credentials: 'same-origin', cache: 'reload' });
          // Reuse immutable shared assets already saved by the converter; the HTML
          // must belong to this build and is always fetched before marking complete.
          let response = path.startsWith('/_app/immutable/') ? await caches.match(request, { ignoreSearch: true }) : undefined;
          response ??= await fetch(request);
          if (!response.ok || response.type === 'opaque' || response.redirected || new URL(response.url || request.url).origin !== origin) {
            throw new Error('Module could not be saved');
          }
          await target.put(request, response.clone());
        }
      }
      await Promise.all([copy(), copy(), copy()]);
      await target.put(completePath(module), new Response(module.revision));
      return true;
    })().finally(() => pending.delete(module.id));
    pending.set(module.id, work);
    return work;
  }
  self.addEventListener('install', event => {
    // A previously opened module remains complete across app updates. New users
    // still install only the converter; there is no speculative module download.
    event.waitUntil((async () => {
      const keys = await caches.keys();
      for (const module of modules) {
        for (const key of keys.filter(key => key.startsWith(prefix(module)) && key !== cacheName(module))) {
          if (await (await caches.open(key)).match(completePath(module))) { await save(module); break; }
        }
      }
    })());
  });
  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(modules.flatMap(module => keys.filter(key => key.startsWith(prefix(module)) && key !== cacheName(module)).map(key => caches.delete(key))));
    })());
  });
  self.addEventListener('message', event => {
    const module = modules.find(module => module.id === event.data?.module);
    if (!module || !event.source || !event.ports?.[0]) return;
    let clientUrl;
    try { clientUrl = new URL(event.source.url); } catch { return; }
    if (clientUrl.origin !== origin) return;
    if (event.data.type === 'NOAT_MODULE_STATUS') {
      event.waitUntil(complete(module).then(ready => event.ports[0].postMessage({ ready })));
    } else if (event.data.type === 'NOAT_CACHE_MODULE' && typeof event.data.pathname === 'string' && event.data.pathname.replace(/\/$/, '') === module.path) {
      // WindowClient.url can retain the original document URL after client-side
      // navigation. The page supplies its current path; the asset list always
      // comes from this build, never from that message.
      event.waitUntil(save(module).then(ready => event.ports[0].postMessage({ ready })).catch(() => event.ports[0].postMessage({ ready: false })));
    }
  });
  self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== origin) return;
    const module = modules.find(module => module.optional.includes(url.pathname)
      || event.request.mode === 'navigate' && url.pathname.replace(/\/$/, '') === module.path);
    if (!module) return;
    // Shared assets are left to Workbox's precache listener. Never respond to
    // account/auth/API requests, and never cache a request chosen by the client.
    const path = event.request.mode === 'navigate' ? module.path : url.pathname;
    event.respondWith((async () => {
      if (await complete(module)) {
        const response = await (await caches.open(cacheName(module))).match(`${origin}${path}`);
        if (response) return response;
      }
      return fetch(event.request);
    })());
  });
})();
