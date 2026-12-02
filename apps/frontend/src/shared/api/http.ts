import { apiErrorSchema, type ApiError } from '@takt/contracts';
import type { z } from 'zod';

const API_BASE = '/api';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly apiError: ApiError;

  constructor(status: number, apiError: ApiError) {
    super(apiError.message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.apiError = apiError;
  }
}

export class ApiResponseError extends Error {
  constructor(path: string, options: { cause: unknown }) {
    super(`Response from ${path} does not match the expected schema`, options);
    this.name = 'ApiResponseError';
  }
}

export type ApiFetchInit<S extends z.ZodType> = Omit<RequestInit, 'body'> & {
  schema: S;
  body?: unknown;
};

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => undefined);
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success) return parsed.data;
  return {
    statusCode: response.status,
    error: response.statusText || 'Error',
    message: `Request failed with status ${response.status}`,
  };
}

export async function apiFetch<S extends z.ZodType>(
  path: string,
  { schema, body, headers: initHeaders, ...init }: ApiFetchInit<S>,
): Promise<z.output<S>> {
  const headers = new Headers(initHeaders);
  headers.set('Accept', 'application/json');
  if (body !== undefined) headers.set('Content-Type', 'application/json');

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (!response.ok) {
    throw new ApiRequestError(response.status, await toApiError(response));
  }

  const parsed = schema.safeParse(await response.json());
  if (!parsed.success) throw new ApiResponseError(path, { cause: parsed.error });
  return parsed.data;
}
