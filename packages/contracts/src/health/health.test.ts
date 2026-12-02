import { describe, expect, it } from 'vitest';
import { healthResponseSchema } from './health.js';

describe('healthResponseSchema', () => {
  it('accepts a terminus response', () => {
    const result = healthResponseSchema.safeParse({
      status: 'ok',
      info: { database: { status: 'up' } },
      error: {},
      details: { database: { status: 'up', latencyMs: 3 } },
    });
    expect(result.success).toBe(true);
  });

  it('rejects an unknown status', () => {
    const result = healthResponseSchema.safeParse({ status: 'broken', details: {} });
    expect(result.success).toBe(false);
  });
});
