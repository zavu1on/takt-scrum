import type { QueryClient } from '@tanstack/react-query';
import { Navigate, type RouteObject } from 'react-router';
import { ErrorPage } from '@/pages/error-page';
import { ForgotPage } from '@/pages/forgot';
import { InvitePage } from '@/pages/invite';
import { LoginPage } from '@/pages/login';
import { NotFoundPage } from '@/pages/not-found-page';
import { OnboardingPage } from '@/pages/onboarding';
import { OnboardingColleaguesPage } from '@/pages/onboarding-colleagues';
import { OnboardingFirstProjectPage } from '@/pages/onboarding-first-project';
import { OnboardingNewOrganizationPage } from '@/pages/onboarding-new-organization';
import { OrgHomePage } from '@/pages/org-home';
import { OrgSettingsGeneralPage } from '@/pages/org-settings-general';
import { OrgSettingsInvitationsPage } from '@/pages/org-settings-invitations';
import { OrgSettingsMembersPage } from '@/pages/org-settings-members';
import { ProjectActiveSprintPage } from '@/pages/project-active-sprint';
import { ProjectBacklogPage } from '@/pages/project-backlog';
import { ProjectBoardPage } from '@/pages/project-board';
import { ProjectReportsPage } from '@/pages/project-reports';
import { ProjectRetroPage } from '@/pages/project-retro';
import { ProjectSettingsPage } from '@/pages/project-settings';
import { ProjectSprintPage } from '@/pages/project-sprint';
import { ProjectSprintHistoryPage } from '@/pages/project-sprint-history';
import { ProjectVelocityPage } from '@/pages/project-velocity';
import { ProjectsPage } from '@/pages/projects';
import { ResetPage } from '@/pages/reset';
import { SettingsAccountPage } from '@/pages/settings-account';
import { SettingsAppearancePage } from '@/pages/settings-appearance';
import { SettingsProfilePage } from '@/pages/settings-profile';
import { SettingsSecurityPage } from '@/pages/settings-security';
import { SignupPage } from '@/pages/signup';
import { AppLayout } from './app-layout';
import { GuestLayout } from './guest-layout';
import { InviteLayout } from './invite-layout';
import { OrganizationLayout } from './organization-layout';
import { ProjectLayout } from './project-layout';
import { loadCurrentUser, redirectFromRoot, requireGuest, requireUser } from './route-guards';
import { RootLayout } from './root-layout';
import { OrgSettingsShell } from '@/widgets/org-settings-shell';
import { ReportsShell } from '@/widgets/reports-shell';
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
          // The invitation link has no session guard: the layout follows the session.
          Component: InviteLayout,
          loader: loadCurrentUser(queryClient),
          children: [{ path: 'invite/:token', Component: InvitePage }],
        },
        {
          Component: AppLayout,
          loader: requireUser(queryClient),
          children: [
            { path: 'onboarding', Component: OnboardingPage },
            { path: 'onboarding/new', Component: OnboardingNewOrganizationPage },
            { path: 'onboarding/new/:orgSlug/colleagues', Component: OnboardingColleaguesPage },
            { path: 'onboarding/new/:orgSlug/project', Component: OnboardingFirstProjectPage },
            {
              path: 'o/:orgSlug',
              Component: OrganizationLayout,
              children: [
                { index: true, Component: OrgHomePage },
                { path: 'projects', Component: ProjectsPage },
                {
                  path: 'p/:projectKey',
                  Component: ProjectLayout,
                  children: [
                    { index: true, element: <Navigate to="backlog" replace /> },
                    { path: 'backlog', Component: ProjectBacklogPage },
                    { path: 'issues/:issueKey', Component: ProjectBacklogPage },
                    { path: 'board', Component: ProjectBoardPage },
                    { path: 'board/issues/:issueKey', Component: ProjectBoardPage },
                    { path: 'sprints/active', Component: ProjectActiveSprintPage },
                    { path: 'sprints/:sprintNumber', Component: ProjectSprintPage },
                    { path: 'sprints/:sprintNumber/retro', Component: ProjectRetroPage },
                    {
                      // No path: the frame is shared by two addresses and stays between them.
                      Component: ReportsShell,
                      children: [
                        {
                          path: 'reports',
                          children: [
                            { index: true, Component: ProjectReportsPage },
                            { path: 'velocity', Component: ProjectVelocityPage },
                          ],
                        },
                        { path: 'sprints', Component: ProjectSprintHistoryPage },
                      ],
                    },
                    { path: 'settings', Component: ProjectSettingsPage },
                  ],
                },
                {
                  path: 'settings',
                  Component: OrgSettingsShell,
                  children: [
                    { index: true, element: <Navigate to="general" replace /> },
                    { path: 'general', Component: OrgSettingsGeneralPage },
                    { path: 'members', Component: OrgSettingsMembersPage },
                    { path: 'invitations', Component: OrgSettingsInvitationsPage },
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
