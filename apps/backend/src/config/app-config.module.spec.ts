import { Test } from '@nestjs/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadAppConfigModule() {
  const { AppConfigModule } = await import('./app-config.module.js');
  await Test.createTestingModule({ imports: [AppConfigModule] }).compile();
}

describe('AppConfigModule', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does not start with E2E_CLOCK=true in production and names E2E_CLOCK', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('E2E_CLOCK', 'true');
    vi.stubEnv('DATABASE_URL', 'postgresql://takt:takt@localhost:5440/takt');
    vi.stubEnv('BETTER_AUTH_SECRET', 'x'.repeat(32));
    // ConfigModule reads and validates the environment when the module is imported.
    vi.resetModules();

    await expect(loadAppConfigModule()).rejects.toThrow('E2E_CLOCK');
  });
});
