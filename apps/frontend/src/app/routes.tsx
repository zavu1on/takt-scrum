import type { QueryClient } from '@tanstack/react-query';
import type { RouteObject } from 'react-router';
import { ErrorPage } from '@/pages/error-page';
import { LoginPage } from '@/pages/login';
import { NotFoundPage } from '@/pages/not-found-page';
import { OnboardingPage } from '@/pages/onboarding';
import { SignupPage } from '@/pages/signup';
import { GuestLayout } from './guest-layout';
import { redirectFromRoot, requireGuest, requireUser } from './route-guards';
import { RootLayout } from './root-layout';

export function createRoutes(queryClient: QueryClient): RouteObject[] {
  return [
    {
      path: '/',
      Component: RootLayout,
      ErrorBoundary: ErrorPage,
      children: [
        { index: true, loader: redirectFromRoot(queryClient) },
        {
          Component: GuestLayout,
          loader: requireGuest(queryClient),
          children: [
            { path: 'login', Component: LoginPage },
            { path: 'signup', Component: SignupPage },
          ],
        },
        { path: 'onboarding', Component: OnboardingPage, loader: requireUser(queryClient) },
        { path: '*', Component: NotFoundPage },
      ],
    },
  ];
}
