import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'pnpm --filter @takt/backend dev',
      cwd: repoRoot,
      url: 'http://[::1]:5000/api/health',
      // Every test signs up users from one IP, so the default auth rate limit (20 per minute) would answer 429.
      env: { AUTH_RATE_LIMIT_MAX: '1000' },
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
