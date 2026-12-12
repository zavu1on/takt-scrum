import type { QueryClient } from '@tanstack/react-query';
import { Navigate, type RouteObject } from 'react-router';
import { ErrorPage } from '@/pages/error-page';
import { ForgotPage } from '@/pages/forgot';
import { LoginPage } from '@/pages/login';
import { NotFoundPage } from '@/pages/not-found-page';
import { OnboardingPage } from '@/pages/onboarding';
import { ResetPage } from '@/pages/reset';
import { SettingsAccountPage } from '@/pages/settings-account';
import { SettingsAppearancePage } from '@/pages/settings-appearance';
import { SettingsProfilePage } from '@/pages/settings-profile';
import { SettingsSecurityPage } from '@/pages/settings-security';
import { SignupPage } from '@/pages/signup';
import { AppLayout } from './app-layout';
import { GuestLayout } from './guest-layout';
import { redirectFromRoot, requireGuest, requireUser } from './route-guards';
import { RootLayout } from './root-layout';
import { SettingsShell } from '@/widgets/settings-shell';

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
        {
          // Recovery pages stay open to guests and signed-in users: no session guards.
          Component: GuestLayout,
          children: [
            { path: 'forgot', Component: ForgotPage },
            { path: 'reset/:token', Component: ResetPage },
          ],
        },
        {
          Component: AppLayout,
          loader: requireUser(queryClient),
          children: [
            { path: 'onboarding', Component: OnboardingPage },
            {
              path: 'me',
              Component: SettingsShell,
              children: [
                // A component, not a loader: loaders of nested routes run next to the guard, and the guard must win.
                { index: true, element: <Navigate to="/me/profile" replace /> },
                { path: 'profile', Component: SettingsProfilePage },
                { path: 'appearance', Component: SettingsAppearancePage },
                { path: 'security', Component: SettingsSecurityPage },
                { path: 'account', Component: SettingsAccountPage },
              ],
            },
          ],
        },
        { path: '*', Component: NotFoundPage },
      ],
    },
  ];
}
