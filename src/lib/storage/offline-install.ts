/** Start the full offline cache after first-screen data, without waiting forever
 * for a failed request. Keep all converter panels offline; other modules opt in on visit. */
export function scheduleOfflineInstall(onError: () => void) {
  let started = false;
  let idle: number | undefined;
  let queued: ReturnType<typeof setTimeout> | undefined;
  const install = () => {
    if (started) return;
    started = true;
    clearTimeout(deadline);
    window.removeEventListener('load', ready);
    void navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(onError);
  };
  const deadline = setTimeout(install, 10_000);
  function ready() {
    if (started || idle !== undefined || queued !== undefined) return;
    if (document.readyState !== 'complete') {
      window.addEventListener('load', ready, { once: true });
      return;
    }
    window.removeEventListener('load', ready);
    if ('requestIdleCallback' in window) idle = window.requestIdleCallback(install, { timeout: 1000 });
    else queued = setTimeout(install, 0);
  }
  return {
    ready,
    stop() {
      started = true;
      clearTimeout(deadline);
      clearTimeout(queued);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      window.removeEventListener('load', ready);
    }
  };
}
