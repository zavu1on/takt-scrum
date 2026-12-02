import { http, HttpResponse } from 'msw';
import { z } from 'zod';
import { server } from '@/test/server';
import { apiFetch, ApiRequestError } from './http';

const schema = z.object({ id: z.number() });

describe('apiFetch', () => {
  it('returns data parsed by the schema on 200', async () => {
    server.use(http.get('*/api/thing', () => HttpResponse.json({ id: 1 })));
    await expect(apiFetch('/thing', { schema })).resolves.toEqual({ id: 1 });
  });

  it('throws ApiRequestError with ApiError fields on 404', async () => {
    const apiError = { statusCode: 404, error: 'Not Found', message: 'No such thing' };
    server.use(http.get('*/api/thing', () => HttpResponse.json(apiError, { status: 404 })));

    const error = await apiFetch('/thing', { schema }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 404, apiError });
  });

  it('throws when the response does not match the schema', async () => {
    server.use(http.get('*/api/thing', () => HttpResponse.json({ id: 'nope' })));
    await expect(apiFetch('/thing', { schema })).rejects.toThrow(/does not match/);
  });
});
