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
  // FormData sets its own multipart header with the boundary, so it is sent as it is.
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers.set('Content-Type', 'application/json');

  const response = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    ...init,
    headers,
    body: body === undefined || isForm ? (body as FormData | undefined) : JSON.stringify(body),
  });

  if (!response.ok) {
    throw new ApiRequestError(response.status, await toApiError(response));
  }

  // `204 No Content` has no body, so the schema (`z.void()`) is checked against `undefined`.
  const parsed = schema.safeParse(response.status === 204 ? undefined : await response.json());
  if (!parsed.success) throw new ApiResponseError(path, { cause: parsed.error });
  return parsed.data;
}
