import { randomUUID } from 'node:crypto';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

export const TEST_PASSWORD = 'correct-horse-battery';

export interface TestUser {
  name: string;
  email: string;
  password: string;
}

interface Fixtures {
  /** Registers a new user through the API with a unique email. */
  createUser: (name?: string) => Promise<TestUser>;
  /** A page of a context that is already signed in as a fresh user. */
  signedInPage: { page: Page; user: TestUser };
}

async function signUp(request: APIRequestContext, user: TestUser) {
  const response = await request.post(`${BACKEND_URL}/api/auth/sign-up/email`, {
    headers: { Origin: APP_ORIGIN },
    data: { ...user, timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), `sign-up failed: ${response.status()}`).toBe(true);
}

export const test = base.extend<Fixtures>({
  createUser: async ({ request }, use) => {
    await use(async (name = 'Анна') => {
      const user = {
        name,
        email: `user-${randomUUID()}@example.com`,
        password: TEST_PASSWORD,
      };
      await signUp(request, user);
      return user;
    });
  },
  signedInPage: async ({ browser, playwright }, use) => {
    const user: TestUser = {
      name: 'Анна',
      email: `user-${randomUUID()}@example.com`,
      password: TEST_PASSWORD,
    };
    // A separate API context keeps the cookie, which is then saved as storageState.
    const api = await playwright.request.newContext();
    await signUp(api, user);
    const storageState = await api.storageState();
    await api.dispose();

    const context = await browser.newContext({
      baseURL: APP_ORIGIN,
      storageState,
      locale: 'ru-RU',
    });
    const page = await context.newPage();
    await use({ page, user });
    await context.close();
  },
});

export { expect };
