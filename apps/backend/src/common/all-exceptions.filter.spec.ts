import { type ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import { apiErrorSchema } from '@takt/contracts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function run(exception: unknown) {
  const json = vi.fn<(body: unknown) => void>();
  const res = {
    getHeader: () => 'req-1',
    status: vi.fn<(code: number) => unknown>().mockReturnValue({ json }),
  };
  const req = { method: 'GET', originalUrl: '/api/x' };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }),
  } as unknown as ArgumentsHost;

  new AllExceptionsFilter().catch(exception, host);

  return { status: res.status.mock.calls[0]?.[0], body: json.mock.calls[0]?.[0] };
}

describe('AllExceptionsFilter', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it('maps NotFoundException to ApiError', () => {
    const { status, body } = run(new NotFoundException('Sprint not found'));

    expect(status).toBe(404);
    expect(apiErrorSchema.parse(body)).toMatchObject({
      statusCode: 404,
      error: 'Not Found',
      message: 'Sprint not found',
      requestId: 'req-1',
    });
  });

  it('maps an arbitrary Error to 500 without leaking its message', () => {
    const { status, body } = run(new Error('secret connection string'));

    expect(status).toBe(500);
    expect(apiErrorSchema.parse(body).statusCode).toBe(500);
    expect(JSON.stringify(body)).not.toContain('secret');
  });
});
