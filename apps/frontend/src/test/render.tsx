import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ComponentType } from 'react';
import { createMemoryRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import type { Locale } from '@takt/contracts';
import { LocaleSync } from '@/app/locale-sync';
import { ThemeSync } from '@/app/theme-sync';
import { createRoutes } from '@/app/routes';
import { i18n, LOCALE_STORAGE_KEY } from '@/shared/i18n';
import { ThemeProvider } from '@/shared/lib/theme';

/** Every route of the app with a key that is the same for each call of `createRoutes`. */
const keyedRoutes = (routes: RouteObject[], parent = ''): [string, RouteObject][] =>
  routes.flatMap((route, index) => {
    const key = `${parent}/${index}`;
    return [[key, route], ...keyedRoutes(route.children ?? [], key)];
  });

// The code of the pages is loaded before the tests. Loaded during a test, it would make the first
// move to a page take an unknown time, and the address changes before React draws the page.
// A page whose `import()` fails stays lazy, so a test can check what the user sees then.
const pages = new Map<string, ComponentType>();
await Promise.all(
  keyedRoutes(createRoutes(new QueryClient())).map(async ([key, { lazy }]) => {
    if (typeof lazy !== 'function') return;
    const loaded = await lazy().catch(() => undefined);
    if (loaded?.Component) pages.set(key, loaded.Component);
  }),
);

function createLoadedRoutes(queryClient: QueryClient) {
  const routes = createRoutes(queryClient);
  for (const [key, route] of keyedRoutes(routes)) {
    const Component = pages.get(key);
    if (Component) Object.assign(route, { Component, lazy: undefined });
  }
  return routes;
}

interface RenderOptions {
  /** Interface language. Defaults to `ru`. `null` leaves the stored choice and browser languages alone. */
  locale?: Locale | null;
  /** The client of the app. By default one without retries and with an instantly stale cache. */
  queryClient?: QueryClient;
  /** Renders in React StrictMode, like the app does. */
  strict?: boolean;
}

export function renderWithProviders(
  route = '/',
  {
    locale = 'ru',
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    }),
    strict = false,
  }: RenderOptions = {},
) {
  if (locale) {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    void i18n.changeLanguage(locale);
  }
  const router = createMemoryRouter(createLoadedRoutes(queryClient), { initialEntries: [route] });

  const result = render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <LocaleSync />
        <ThemeSync />
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ThemeProvider>,
    { reactStrictMode: strict },
  );
  return { ...result, router, queryClient };
}
