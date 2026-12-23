import type { CurrentUserResponse } from '@takt/contracts';
import { http, HttpResponse } from 'msw';

export function makeUser(overrides: Partial<CurrentUserResponse> = {}): CurrentUserResponse {
  return {
    id: '3f1c2a52-6a0e-4a3b-9d61-0a1f6a0f0a11',
    email: 'anna@example.com',
    name: 'Анна',
    emailVerified: false,
    avatarUrl: null,
    timezone: 'Europe/Moscow',
    locale: 'ru',
    theme: 'system',
    ...overrides,
  };
}

export const meAs = (user: CurrentUserResponse) =>
  http.get('*/api/me', () => HttpResponse.json(user));

export const meAsGuest = () =>
  http.get('*/api/me', () =>
    HttpResponse.json(
      { statusCode: 401, error: 'Unauthorized', message: 'Unauthorized' },
      { status: 401 },
    ),
  );

/** Keeps every session request open until `release` is called, so a route loader stays pending. */
export function meHeld(user: CurrentUserResponse) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  const handler = http.get('*/api/me', async () => {
    await released;
    return HttpResponse.json(user);
  });
  return { handler, release };
}
