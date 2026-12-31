import type { QueryClient } from '@tanstack/react-query';
import type { ComponentType } from 'react';
import { Navigate, type RouteObject } from 'react-router';
import { ErrorPage } from '@/pages/error-page';
import { AppLayout } from './app-layout';
import type { PageHandle, PageTitle } from './document-title';
import { GuestLayout } from './guest-layout';
import { InviteLayout } from './invite-layout';
import { OrganizationLayout } from './organization-layout';
import { ProjectLayout } from './project-layout';
import { loadCurrentUser, redirectFromRoot, requireGuest, requireUser } from './route-guards';
import { RootLayout } from './root-layout';
import { PageLoadError } from '@/shared/lib/page-load-error';
import { OrgSettingsShell } from '@/widgets/org-settings-shell';
import { ReportsShell } from '@/widgets/reports-shell';
import { SettingsShell } from '@/widgets/settings-shell';

type Translate = Parameters<PageTitle>[0];

const page = (title: PageTitle): PageHandle => ({ title });
const projectPage = (section: (t: Translate) => string) =>
  page((t, params) => [section(t), params.projectKey]);
const issueCard = page((_t, params) => [params.issueKey]);
const organizationHome: PageHandle = { title: 'organization' };

/** Loads the code of a page when the page is opened for the first time. */
const lazyPage = (load: () => Promise<ComponentType>) => async () => {
  try {
    return { Component: await load() };
  } catch (cause) {
    throw new PageLoadError(cause);
  }
};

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
            {
              path: 'login',
              lazy: lazyPage(async () => (await import('@/pages/login')).LoginPage),
              handle: page((t) => [t('auth:signIn.title')]),
            },
            {
              path: 'signup',
              lazy: lazyPage(async () => (await import('@/pages/signup')).SignupPage),
              handle: page((t) => [t('auth:signUp.title')]),
            },
          ],
        },
        {
          // Recovery pages stay open to guests and signed-in users: no session guards.
          Component: GuestLayout,
          children: [
            {
              path: 'forgot',
              lazy: lazyPage(async () => (await import('@/pages/forgot')).ForgotPage),
              handle: page((t) => [t('auth:forgot.title')]),
            },
            {
              path: 'reset/:token',
              lazy: lazyPage(async () => (await import('@/pages/reset')).ResetPage),
              handle: page((t) => [t('auth:reset.title')]),
            },
          ],
        },
        {
          // The invitation link has no session guard: the layout follows the session.
          Component: InviteLayout,
          loader: loadCurrentUser(queryClient),
          children: [
            {
              path: 'invite/:token',
              lazy: lazyPage(async () => (await import('@/pages/invite')).InvitePage),
              handle: page((t) => [t('invitations:title')]),
            },
          ],
        },
        {
          Component: AppLayout,
          loader: requireUser(queryClient),
          children: [
            {
              path: 'onboarding',
              lazy: lazyPage(async () => (await import('@/pages/onboarding')).OnboardingPage),
              handle: page((t) => [t('common:onboarding.organizations.title')]),
            },
            {
              path: 'onboarding/new',
              lazy: lazyPage(
                async () =>
                  (await import('@/pages/onboarding-new-organization'))
                    .OnboardingNewOrganizationPage,
              ),
              handle: page((t) => [t('organizations:create.title')]),
            },
            {
              path: 'onboarding/new/:orgSlug/colleagues',
              lazy: lazyPage(
                async () =>
                  (await import('@/pages/onboarding-colleagues')).OnboardingColleaguesPage,
              ),
              handle: page((t) => [t('organizations:colleagues.title')]),
            },
            {
              path: 'onboarding/new/:orgSlug/project',
              lazy: lazyPage(
                async () =>
                  (await import('@/pages/onboarding-first-project')).OnboardingFirstProjectPage,
              ),
              handle: page((t) => [t('organizations:firstProject.title')]),
            },
            {
              path: 'o/:orgSlug',
              Component: OrganizationLayout,
              children: [
                {
                  index: true,
                  lazy: lazyPage(async () => (await import('@/pages/org-home')).OrgHomePage),
                  handle: organizationHome,
                },
                {
                  path: 'projects',
                  lazy: lazyPage(async () => (await import('@/pages/projects')).ProjectsPage),
                  handle: page((t) => [t('projects:title')]),
                },
                {
                  path: 'p/:projectKey',
                  Component: ProjectLayout,
                  children: [
                    { index: true, element: <Navigate to="backlog" replace /> },
                    {
                      path: 'backlog',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-backlog')).ProjectBacklogPage,
                      ),
                      handle: projectPage((t) => t('projects:project.tabs.backlog')),
                    },
                    {
                      path: 'issues/:issueKey',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-backlog')).ProjectBacklogPage,
                      ),
                      handle: issueCard,
                    },
                    {
                      path: 'board',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-board')).ProjectBoardPage,
                      ),
                      handle: projectPage((t) => t('projects:project.tabs.board')),
                    },
                    {
                      path: 'board/issues/:issueKey',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-board')).ProjectBoardPage,
                      ),
                      handle: issueCard,
                    },
                    {
                      path: 'sprints/active',
                      lazy: lazyPage(
                        async () =>
                          (await import('@/pages/project-active-sprint')).ProjectActiveSprintPage,
                      ),
                      handle: projectPage((t) => t('projects:project.tabs.sprint')),
                    },
                    {
                      path: 'sprints/:sprintNumber',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-sprint')).ProjectSprintPage,
                      ),
                      handle: projectPage((t) => t('projects:project.tabs.sprint')),
                    },
                    {
                      path: 'sprints/:sprintNumber/retro',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-retro')).ProjectRetroPage,
                      ),
                      handle: projectPage((t) => t('retro:block.title')),
                    },
                    {
                      // No path: the frame is shared by two addresses and stays between them.
                      Component: ReportsShell,
                      children: [
                        {
                          path: 'reports',
                          children: [
                            {
                              index: true,
                              lazy: lazyPage(
                                async () =>
                                  (await import('@/pages/project-reports')).ProjectReportsPage,
                              ),
                              handle: projectPage((t) => t('reports:tabs.burndown')),
                            },
                            {
                              path: 'velocity',
                              lazy: lazyPage(
                                async () =>
                                  (await import('@/pages/project-velocity')).ProjectVelocityPage,
                              ),
                              handle: projectPage((t) => t('reports:tabs.velocity')),
                            },
                          ],
                        },
                        {
                          path: 'sprints',
                          lazy: lazyPage(
                            async () =>
                              (await import('@/pages/project-sprint-history'))
                                .ProjectSprintHistoryPage,
                          ),
                          handle: projectPage((t) => t('sprints:history.title')),
                        },
                      ],
                    },
                    {
                      path: 'settings',
                      lazy: lazyPage(
                        async () => (await import('@/pages/project-settings')).ProjectSettingsPage,
                      ),
                      handle: projectPage((t) => t('projects:project.tabs.settings')),
                    },
                  ],
                },
                {
                  path: 'settings',
                  Component: OrgSettingsShell,
                  children: [
                    { index: true, element: <Navigate to="general" replace /> },
                    {
                      path: 'general',
                      lazy: lazyPage(
                        async () =>
                          (await import('@/pages/org-settings-general')).OrgSettingsGeneralPage,
                      ),
                      handle: page((t) => [t('organizations:settings.sections.general')]),
                    },
                    {
                      path: 'members',
                      lazy: lazyPage(
                        async () =>
                          (await import('@/pages/org-settings-members')).OrgSettingsMembersPage,
                      ),
                      handle: page((t) => [t('organizations:settings.sections.members')]),
                    },
                    {
                      path: 'invitations',
                      lazy: lazyPage(
                        async () =>
                          (await import('@/pages/org-settings-invitations'))
                            .OrgSettingsInvitationsPage,
                      ),
                      handle: page((t) => [t('organizations:settings.sections.invitations')]),
                    },
                  ],
                },
              ],
            },
            {
              path: 'me',
              Component: SettingsShell,
              children: [
                // A component, not a loader: loaders of nested routes run next to the guard, and the guard must win.
                { index: true, element: <Navigate to="/me/profile" replace /> },
                {
                  path: 'profile',
                  lazy: lazyPage(
                    async () => (await import('@/pages/settings-profile')).SettingsProfilePage,
                  ),
                  handle: page((t) => [t('common:settings.sections.profile')]),
                },
                {
                  path: 'appearance',
                  lazy: lazyPage(
                    async () =>
                      (await import('@/pages/settings-appearance')).SettingsAppearancePage,
                  ),
                  handle: page((t) => [t('common:settings.sections.appearance')]),
                },
                {
                  path: 'security',
                  lazy: lazyPage(
                    async () => (await import('@/pages/settings-security')).SettingsSecurityPage,
                  ),
                  handle: page((t) => [t('common:settings.sections.security')]),
                },
                {
                  path: 'account',
                  lazy: lazyPage(
                    async () => (await import('@/pages/settings-account')).SettingsAccountPage,
                  ),
                  handle: page((t) => [t('common:settings.sections.account')]),
                },
              ],
            },
          ],
        },
        {
          path: '*',
          lazy: lazyPage(async () => (await import('@/pages/not-found-page')).NotFoundPage),
          handle: page((t) => [t('common:notFound.title')]),
        },
      ],
    },
  ];
}
