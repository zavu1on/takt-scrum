import { userAdditionalFields } from '@takt/contracts';
import { inferAdditionalFields } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/**
 * Better Auth drops the response headers from its error object. This fetch copies the
 * `Retry-After` header of a failed response into the JSON body as `retryAfter` (seconds),
 * so the error carries it to the form.
 */
async function fetchWithRetryAfter(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(input, init);
  const retryAfter = Number(response.headers.get('Retry-After'));
  if (response.ok || !Number.isFinite(retryAfter) || retryAfter <= 0) return response;
  try {
    const body: unknown = await response.clone().json();
    if (typeof body !== 'object' || body === null) return response;
    return new Response(JSON.stringify({ ...body, retryAfter }), {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  } catch {
    return response;
  }
}

export const authClient = createAuthClient({
  baseURL: window.location.origin,
  plugins: [inferAdditionalFields({ user: userAdditionalFields })],
  fetchOptions: { customFetchImpl: fetchWithRetryAfter },
});

/** Reads the seconds to wait from an error returned by `authClient`, if the server sent them. */
export function retryAfterSeconds(error: object | null | undefined): number | undefined {
  if (!error || !('retryAfter' in error)) return undefined;
  return typeof error.retryAfter === 'number' ? error.retryAfter : undefined;
}
