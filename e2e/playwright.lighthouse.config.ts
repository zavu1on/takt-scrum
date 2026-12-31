import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// The measurement of `pnpm lighthouse`. It expects a production build, which the command makes.
const repoRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
  globalSetup: './global-setup.ts',
  // Runs that share the machine would spoil the timings of each other.
  workers: 1,
  reporter: 'list',
  projects: [
    { name: 'demo-seed', testDir: './demo', testMatch: 'seed.setup.ts' },
    {
      name: 'lighthouse',
      testDir: './lighthouse',
      testMatch: '*.spec.ts',
      dependencies: ['demo-seed'],
    },
  ],
  // A server that runs already is not the build, so it is never reused.
  webServer: [
    {
      command: 'pnpm --filter @takt/backend exec node dist/main.js',
      cwd: repoRoot,
      url: 'http://[::1]:5000/api/health',
      // Every run calls the API from one IP, so the default limits would answer 429.
      env: {
        NODE_ENV: 'development',
        PORT: '5000',
        AUTH_RATE_LIMIT_MAX: '1000',
        THROTTLE_LIMIT: '100000',
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @takt/frontend exec vite preview --port 3000 --strictPort',
      cwd: repoRoot,
      url: 'http://[::1]:3000',
      stdout: 'pipe',
      wait: { stdout: /Local:/ },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
