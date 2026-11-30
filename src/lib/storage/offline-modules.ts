export type OfflineModule = 'indices';

function message(worker: ServiceWorker, type: string, module: OfflineModule, timeout: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise(resolve => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => finish(false), timeout);
    const abort = () => finish(false);
    function finish(ready: boolean) { clearTimeout(timer); channel.port1.close(); signal?.removeEventListener('abort', abort); resolve(ready); }
    channel.port1.onmessage = event => finish(event.data?.ready === true);
    signal?.addEventListener('abort', abort, { once: true });
    try { worker.postMessage({ type, module, pathname: location.pathname }, [channel.port2]); } catch { finish(false); }
  });
}

/** Call only from the visited module after its first useful content has loaded. */
export async function cacheModuleForOffline(module: OfflineModule): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  if (location.pathname.replace(/\/$/, '') !== `/${module}`) return false;
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const registration = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>(resolve => timer = setTimeout(() => resolve(null), 90_000))
    ]).finally(() => clearTimeout(timer));
    if (!registration?.active) return false;
    const deadline = Date.now() + 90_000;
    let worker = registration.active;
    // A visitor upgrading from the converter-only build may still have its old
    // worker when ready resolves. Repeat against the new controller when it wins.
    while (Date.now() < deadline) {
      const abort = new AbortController();
      let changed!: () => void;
      const replacement = new Promise<ServiceWorker>(resolve => {
        changed = () => {
          const next = navigator.serviceWorker.controller;
          if (next && next !== worker) resolve(next);
        };
        navigator.serviceWorker.addEventListener('controllerchange', changed);
      });
      const result = await Promise.race([message(worker, 'NOAT_CACHE_MODULE', module, deadline - Date.now(), abort.signal), replacement]);
      navigator.serviceWorker.removeEventListener('controllerchange', changed);
      abort.abort();
      if (typeof result === 'boolean') return result;
      worker = result;
    }
    return false;
  } catch { return false; }
}

export async function isModuleAvailableOffline(module: OfflineModule): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false;
  try {
    const worker = navigator.serviceWorker.controller ?? (await navigator.serviceWorker.getRegistration())?.active;
    return worker ? await message(worker, 'NOAT_MODULE_STATUS', module, 1500) : false;
  } catch { return false; }
}
