import { describe, expect, it } from 'vitest';
import { envSchema } from './env.js';

describe('envSchema', () => {
  it('rejects a config without DATABASE_URL', () => {
    expect(envSchema.safeParse({}).success).toBe(false);
  });

  it('fills in defaults', () => {
    const env = envSchema.parse({ DATABASE_URL: 'postgresql://takt:takt@localhost:5440/takt' });

    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 5000,
      LOG_LEVEL: 'info',
      THROTTLE_TTL_MS: 60_000,
      THROTTLE_LIMIT: 100,
    });
  });
});
