import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Report screenshots, not tests: kept out of `pnpm test:e2e` by using a separate testDir.
// Run with SHOTS_ROUTES=<routes.json> SHOTS_DIR=<output folder>, see screenshots/capture.spec.ts.
export default defineConfig({
  ...base,
  testDir: './screenshots',
  retries: 0,
  reporter: [['list']],
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    // A Chromium device: only Chromium is installed, and iPhone descriptors default to WebKit.
    { name: 'mobile', use: { ...devices['Pixel 8'] } },
  ],
});
