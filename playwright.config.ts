import { defineConfig } from '@playwright/test';

const port = process.env.TEST_PORT ?? '4178';

export default defineConfig({
  testDir: './tests/e2e',
  use: {
    browserName: process.env.TEST_BROWSER === 'webkit' ? 'webkit' : 'chromium',
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: { executablePath: process.env.CHROME_EXECUTABLE }
  },
  webServer: {
    command: `NOAT_DISABLE_INGEST=true pnpm exec vite dev --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: !process.env.CI
  }
});
