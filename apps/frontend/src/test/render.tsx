import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import type { Locale } from '@takt/contracts';
import { LocaleSync } from '@/app/locale-sync';
import { ThemeSync } from '@/app/theme-sync';
import { createRoutes } from '@/app/routes';
import { i18n, LOCALE_STORAGE_KEY } from '@/shared/i18n';
import { ThemeProvider } from '@/shared/lib/theme';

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
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [route] });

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
