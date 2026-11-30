import { defineConfig } from 'vite';
import { withPwa } from '@vite-pwa/sveltekit';
import tailwindcss from '@tailwindcss/vite';
import config from './app.config.js';
import { modulePrecache, withModuleWorker } from './scripts/build/offline-modules.ts';
import { csp } from './scripts/build/content-security.js';

export default defineConfig({ server: { host: 'localhost', port: 4205, strictPort: true }, plugins: [tailwindcss(), withPwa({ ...config, csp, version: { pollInterval: 0 }, adapter: withModuleWorker(config.adapter) }, {
  strategies: 'generateSW',
  injectRegister: false,
  registerType: 'autoUpdate',
  manifest: {
    name: 'Noat', short_name: 'Noat', start_url: '/', scope: '/', display: 'standalone',
    background_color: '#eef1f8', theme_color: '#eef1f8',
    icons: [
      { src: '/noat-app-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/noat-app-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }
    ]
  },
  generateSW: {
    navigateFallback: '/', navigateFallbackAllowlist: [/^\/(?:\?.*)?$/],
    globPatterns: ['client/**/*.{js,css,svg,png,woff,woff2,ttf,webmanifest}', 'prerendered/pages/**/*.html'],
    globIgnores: ['**/api/**', '**/account/**', '**/auth/**', '**/fonts/*.ttf', '**/noat-modules-sw.js'],
    cleanupOutdatedCaches: true, skipWaiting: true, clientsClaim: true,
    manifestTransforms: [modulePrecache],
    runtimeCaching: []
  }
})] });
