import { type ArgumentsHost, Logger, NotFoundException } from '@nestjs/common';
import { apiErrorSchema } from '@takt/contracts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DomainError } from '../shared/domain/domain-error.js';
import { AllExceptionsFilter, type DomainErrorMapping } from './all-exceptions.filter.js';

class SampleError extends DomainError {
  constructor(
    message: string,
    readonly emails: string[] = [],
  ) {
    super(message);
  }
}
class OtherError extends DomainError {}

function run(exception: unknown, mappings: DomainErrorMapping[] = []) {
  const json = vi.fn<(body: unknown) => void>();
  const res = {
    getHeader: () => 'req-1',
    status: vi.fn<(code: number) => unknown>().mockReturnValue({ json }),
  };
  const req = { method: 'GET', originalUrl: '/api/x' };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }),
  } as unknown as ArgumentsHost;

  new AllExceptionsFilter(mappings).catch(exception, host);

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

  it('maps a domain error from the table to its status and code', () => {
    const { status, body } = run(new SampleError('Too big'), [
      { error: SampleError, statusCode: 413, code: 'SAMPLE_CODE' },
    ]);

    expect(status).toBe(413);
    expect(apiErrorSchema.parse(body)).toMatchObject({
      statusCode: 413,
      error: 'Payload Too Large',
      message: 'Too big',
      code: 'SAMPLE_CODE',
    });
  });

  it('omits the code when the table entry has none', () => {
    const { status, body } = run(new SampleError('Bad'), [{ error: SampleError, statusCode: 400 }]);

    expect(status).toBe(400);
    expect(body).not.toHaveProperty('code');
  });

  it('puts the result of the details function into the details field', () => {
    const { body } = run(new SampleError('Already members', ['vera@example.com']), [
      {
        error: SampleError,
        statusCode: 409,
        code: 'ALREADY_MEMBER',
        details: (error) => ({ emails: (error as SampleError).emails }),
      },
    ]);

    expect(apiErrorSchema.parse(body)).toMatchObject({
      statusCode: 409,
      code: 'ALREADY_MEMBER',
      details: { emails: ['vera@example.com'] },
    });
  });

  it('omits the details when the table entry has no details function', () => {
    const { body } = run(new SampleError('Bad'), [{ error: SampleError, statusCode: 400 }]);

    expect(body).not.toHaveProperty('details');
  });

  it('treats a domain error that is not in the table as an unknown error', () => {
    const { status } = run(new OtherError('x'), [{ error: SampleError, statusCode: 400 }]);

    expect(status).toBe(500);
  });
});
