import type { Locale } from '@takt/contracts';
import { QueryClient } from '@tanstack/react-query';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { RouteObject } from 'react-router';
import { beforeEach, describe, expect, it } from 'vitest';
import { createRoutes } from './routes';
import { commentsAre } from '@/test/comments';
import {
  backlogIs,
  issueDetailIs,
  labelsAre,
  makeBoardIssue,
  makeIssueDetail,
  makeSprint,
  myIssuesAre,
} from '@/test/issues';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { activeSprintsAre } from '@/test/sprints';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs, meAsGuest } from '@/test/users';

beforeEach(() => {
  document.title = 'Takt';
});

const title = () => document.title;

/** Anna and the project `TKT` with `TKT-1` in To Do of the active sprint. */
function signedIn(locale: Locale = 'ru') {
  const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
  const tkt = makeProject({ key: 'TKT', name: 'Takt' });
  const sprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });
  const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
  server.use(
    meAs(makeUser({ name: 'Анна', locale })),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, LEAD_ACCESS),
    projectVisitsAccepted(),
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({ sprint, issues }),
    ),
    issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' })),
    commentsAre([]),
    backlogIs([]),
    projectMembersAre([]),
    labelsAre([]),
  );
}

describe('document title', () => {
  it('has a title for every page route', () => {
    const untitled: string[] = [];
    const walk = (routes: RouteObject[], parent: string) => {
      for (const route of routes) {
        const address = [parent, route.path ?? '(index)'].filter(Boolean).join('/');
        if (route.children) walk(route.children, route.path ? address : parent);
        // A route that renders or loads a component and has no children shows a page. The others only redirect.
        else if ((route.Component || route.lazy) && !route.handle) untitled.push(address);
      }
    };

    walk(createRoutes(new QueryClient()), '');

    expect(untitled).toEqual([]);
  });

  it('names the sign-in page', async () => {
    server.use(meAsGuest());
    renderWithProviders('/login');

    await screen.findByRole('heading', { level: 1, name: 'Вход' });
    await expect.poll(title).toBe('Вход · Takt');
  });

  it('names the section and the project of a project page', async () => {
    signedIn();
    renderWithProviders('/o/acme/p/TKT/board');

    await expect.poll(title).toBe('Доска · TKT · Takt');
  });

  it('follows the navigation from the board to a card, back and to the backlog', async () => {
    signedIn();
    renderWithProviders('/o/acme/p/TKT/board');
    const user = userEvent.setup();
    await expect.poll(title).toBe('Доска · TKT · Takt');

    const column = await screen.findByRole('region', { name: /^To Do/ });
    await user.click(within(column).getByRole('button', { name: /Форма входа/ }));
    await expect.poll(title).toBe('TKT-1 · Takt');

    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await user.click(within(panel).getByRole('button', { name: 'Закрыть' }));
    await expect.poll(title).toBe('Доска · TKT · Takt');

    await user.click(screen.getByRole('link', { name: 'Бэклог' }));
    await expect.poll(title).toBe('Бэклог · TKT · Takt');
  });

  it('is in the language of the interface', async () => {
    signedIn('en');
    renderWithProviders('/o/acme/p/TKT/board', { locale: 'en' });

    await expect.poll(title).toBe('Board · TKT · Takt');
  });

  it('names the home of an organization by the organization', async () => {
    signedIn();
    server.use(
      myIssuesAre([]),
      activeSprintsAre([]),
      http.get('*/api/organizations/:orgId/members', () => HttpResponse.json([])),
    );
    renderWithProviders('/o/acme');

    await expect.poll(title).toBe('Acme · Takt');
  });
});
