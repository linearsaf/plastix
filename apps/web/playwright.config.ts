import { defineConfig, devices } from '@playwright/test';

const ci = process.env.CI === 'true';
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000';

// Needs the running stack: Postgres, Valkey, the slicer sandbox and the worker (see CLAUDE.md).
export default defineConfig({
  testDir: 'e2e',
  forbidOnly: ci,
  retries: 0,
  workers: 1,
  reporter: ci ? [['list'], ['html', { open: 'never' }]] : 'list',
  // actionTimeout: a click or fill on a missing element fails at that step instead of hanging
  // until the test timeout and surfacing as an unrelated error in a `finally`.
  use: { baseURL, locale: 'id-ID', trace: 'retain-on-failure', actionTimeout: 15_000 },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // CI serves the production build (`next build` ran before); locally the dev server is reused.
    command: ci ? 'pnpm start' : 'pnpm dev',
    url: baseURL,
    reuseExistingServer: !ci,
    timeout: 180_000,
    stdout: 'pipe',
  },
});
