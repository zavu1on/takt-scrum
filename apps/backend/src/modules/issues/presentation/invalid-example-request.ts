import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
} from '@nestjs/common';
import type { ApiError } from '@takt/contracts';
import type { Response } from 'express';

/** The body of the example project request does not match its contract. */
export class InvalidExampleRequestException extends BadRequestException {}

/**
 * Writes the error with a top-level `code`. The global filter would move the `code` of an
 * `HttpException` into `details`.
 */
@Catch(InvalidExampleRequestException)
export class InvalidExampleRequestFilter implements ExceptionFilter<InvalidExampleRequestException> {
  catch(exception: InvalidExampleRequestException, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const statusCode = exception.getStatus();
    const requestId = res.getHeader('x-request-id');
    res.status(statusCode).json({
      statusCode,
      error: STATUS_CODES[statusCode]!,
      message: exception.message,
      code: 'VALIDATION_ERROR',
      ...(typeof requestId === 'string' ? { requestId } : {}),
    } satisfies ApiError);
  }
}
