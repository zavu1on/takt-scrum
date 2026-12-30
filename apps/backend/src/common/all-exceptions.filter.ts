import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { ApiError } from '@takt/contracts';
import type { Request, Response } from 'express';
import { DomainError } from '../shared/domain/domain-error.js';
import { loggedPath } from './http-logging.js';

/** Tells the filter which HTTP status and `code` a domain error gets. */
export interface DomainErrorMapping {
  error: abstract new (...args: never[]) => DomainError;
  statusCode: number;
  code?: string;
  /** Builds the `details` field of the response from the error. */
  details?: (error: never) => unknown;
}

const REQUEST_ID_HEADER = 'x-request-id';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly domainErrors: readonly DomainErrorMapping[] = []) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<Request>();

    const body =
      exception instanceof HttpException
        ? this.fromHttpException(exception)
        : (this.fromDomainError(exception) ?? this.fromUnknown(exception, req));

    const requestId = res.getHeader(REQUEST_ID_HEADER);
    res.status(body.statusCode).json({
      ...body,
      ...(typeof requestId === 'string' ? { requestId } : {}),
    } satisfies ApiError);
  }

  private fromHttpException(exception: HttpException): ApiError {
    const statusCode = exception.getStatus();
    const response = exception.getResponse();
    const fallbackError = STATUS_CODES[statusCode] ?? 'Error';
    if (typeof response === 'string') {
      return { statusCode, error: fallbackError, message: response };
    }

    const { message, error, statusCode: _status, ...rest } = response as Record<string, unknown>;
    const errorName = typeof error === 'string' ? error : fallbackError;
    // Array messages come from the validation pipe: one entry per issue.
    if (Array.isArray(message)) {
      return { statusCode, error: errorName, message: 'Validation failed', details: message };
    }
    if (typeof message === 'string') {
      return {
        statusCode,
        error: errorName,
        message,
        ...(Object.keys(rest).length > 0 ? { details: rest } : {}),
      };
    }
    // Bodies without a message (e.g. a failed terminus health check) are kept as details.
    return { statusCode, error: errorName, message: exception.message, details: response };
  }

  private fromDomainError(exception: unknown): ApiError | null {
    if (!(exception instanceof DomainError)) return null;
    const mapping = this.domainErrors.find((entry) => exception instanceof entry.error);
    if (mapping === undefined) return null;
    return {
      statusCode: mapping.statusCode,
      error: STATUS_CODES[mapping.statusCode] ?? 'Error',
      message: exception.message,
      ...(mapping.code === undefined ? {} : { code: mapping.code }),
      ...(mapping.details === undefined ? {} : { details: mapping.details(exception as never) }),
    };
  }

  private fromUnknown(exception: unknown, req: Request): ApiError {
    this.logger.error(
      `Unhandled exception on ${req.method} ${loggedPath(req.originalUrl)}`,
      exception instanceof Error ? exception.stack : String(exception),
    );
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error',
    };
  }
}
