import { describe, expect, it } from 'vitest';
import { apiErrorSchema } from './api-error.js';

describe('apiErrorSchema', () => {
  it('accepts a valid error', () => {
    const result = apiErrorSchema.safeParse({
      statusCode: 404,
      error: 'Not Found',
      message: 'Sprint not found',
      requestId: 'req-1',
    });
    expect(result.success).toBe(true);
  });

  it('rejects an error without statusCode', () => {
    const result = apiErrorSchema.safeParse({ error: 'Bad Request', message: 'oops' });
    expect(result.success).toBe(false);
  });
});
