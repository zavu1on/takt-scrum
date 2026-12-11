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

  it('accepts an error with and without a code', () => {
    const base = { statusCode: 400, error: 'Bad Request', message: 'oops' };
    expect(apiErrorSchema.safeParse(base).success).toBe(true);
    const withCode = apiErrorSchema.safeParse({ ...base, code: 'AVATAR_TOO_LARGE' });
    expect(withCode.success && withCode.data.code).toBe('AVATAR_TOO_LARGE');
  });

  it('rejects an error without statusCode', () => {
    const result = apiErrorSchema.safeParse({ error: 'Bad Request', message: 'oops' });
    expect(result.success).toBe(false);
  });
});
