// oxlint-disable-next-line import/no-unassigned-import -- registers jest-dom matchers
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeEach } from 'vitest';
import { server } from './server';

// Listen at import time, not in beforeAll: createAuthClient keeps a reference to the global
// fetch when it is created, and that must be the fetch patched by MSW.
server.listen({ onUnhandledFrame: 'error' });
// GitHub sign-in is off and no accounts are linked by default. Tests override these handlers.
beforeEach(() => {
  server.use(
    http.get('*/api/auth-providers', () => HttpResponse.json({ github: false })),
    http.get('*/api/auth/list-accounts', () => HttpResponse.json([])),
  );
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});
afterAll(() => server.close());

// jsdom does not implement matchMedia.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string): MediaQueryList =>
    ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }) as unknown as MediaQueryList,
});

// jsdom does not implement ResizeObserver, and Radix controls use it.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
