import { browser } from '$app/env';
import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// The shell contains no account data; preferences and private sync load on-device.
export const prerender = true;

export const load: PageLoad = async ({ url }) => {
  // Explicit converter links and QR imports must not be diverted by a default.
  if (!browser || url.searchParams.get('module') === 'converter' || location.hash.startsWith('#prefs')) return;
  let indices = false;
  try {
    const raw = localStorage.getItem('noat-device');
    if (raw && raw.length <= 512 * 1024) {
      const saved = JSON.parse(raw);
      indices = saved?.v === 2 && saved.device?.defaultModule === 'indices';
    }
  } catch { /* Unavailable or invalid device storage retains the converter. */ }
  if (!indices) return;
  if (!navigator.onLine) {
    const { isModuleAvailableOffline } = await import('#lib/storage/offline-modules.ts');
    if (!await isModuleAvailableOffline('indices')) return;
  }
  redirect(307, '/indices');
};
