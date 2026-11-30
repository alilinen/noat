import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/history', workers: 1,
  use: { baseURL: `http://127.0.0.1:${process.env.HISTORY_PORT ?? 4201}`, launchOptions: { executablePath: process.env.CHROME_EXECUTABLE } },
  webServer: { command: `pnpm build && NOAT_DISABLE_INGEST=true HOST=127.0.0.1 PORT=${process.env.HISTORY_PORT ?? 4201} ORIGIN=http://127.0.0.1:${process.env.HISTORY_PORT ?? 4201} node server.mjs`, url: `http://127.0.0.1:${process.env.HISTORY_PORT ?? 4201}` }
});
