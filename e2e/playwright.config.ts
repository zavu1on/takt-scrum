import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
// Absolute, because other configs import this one from their own directory.
const demoDir = fileURLToPath(new URL('demo', import.meta.url));

// Readiness probes use [::1] on purpose: in this WSL setup a connection to an unbound
// 127.0.0.1 port hangs for ~2.5 minutes instead of being refused, which stalls Playwright's
// "is the server already running" check. Vite listens on IPv4 only, so it is awaited via stdout.
export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:3000',
    // Guests get the interface language from the browser, and the tests expect Russian.
    locale: 'ru-RU',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Loads the demo organization once for a run, and only when a test of `demo/` runs.
    { name: 'demo-seed', testDir: demoDir, testMatch: 'seed.setup.ts' },
    {
      name: 'demo',
      testDir: demoDir,
      testMatch: '*.spec.ts',
      dependencies: ['demo-seed'],
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @takt/backend dev',
      cwd: repoRoot,
      url: 'http://[::1]:5000/api/health',
      // All tests call the API from one IP, so the default limits (20 auth requests and 100 requests per minute) would answer 429.
      // E2E_CLOCK lets a test set the current time of its requests (the `now` option of the fixtures).
      env: { AUTH_RATE_LIMIT_MAX: '1000', THROTTLE_LIMIT: '100000', E2E_CLOCK: 'true' },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @takt/frontend dev',
      cwd: repoRoot,
      url: 'http://[::1]:3000',
      stdout: 'pipe',
      wait: { stdout: /Local:/ },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
