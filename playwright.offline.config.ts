import { defineConfig } from '@playwright/test';
const port = process.env.OFFLINE_PORT ?? '4199';
export default defineConfig({
  testDir: './tests/offline', workers: 1,
  use: { baseURL: `http://127.0.0.1:${port}`, launchOptions: { executablePath: process.env.CHROME_EXECUTABLE } },
  webServer: { command: `NOAT_DISABLE_INGEST=true HOST=127.0.0.1 PORT=${port} ORIGIN=http://127.0.0.1:${port} node server.mjs`, url: `http://127.0.0.1:${port}`, reuseExistingServer: false }
});
