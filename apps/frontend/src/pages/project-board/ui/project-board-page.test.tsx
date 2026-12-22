import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { commentsAre } from '@/test/comments';
import {
  issueDetailIs,
  issueUpdates,
  makeBoardIssue,
  makeIssueDetail,
  makeSprint,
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
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

function signedIn(
  issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })],
  access: ProjectAccess = LEAD_ACCESS,
) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({
        sprint: makeSprint({ name: 'Спринт 1', status: 'active' }),
        issues,
      }),
    ),
    commentsAre([]),
  );
}

function openCardDetail() {
  server.use(issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' })));
}

// The panel is not modal and its title is also a button, so the card is searched on the board only.
const card = async () => {
  const column = await screen.findByRole('region', { name: /^To Do/ });
  return within(column).findByRole('button', { name: /Форма входа/ });
};

describe('ProjectBoardPage', () => {
  it('opens the card over the board by a click', async () => {
    signedIn();
    openCardDetail();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await card());
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-1');
    expect(screen.getByRole('heading', { name: 'Спринт 1' })).toBeInTheDocument();
  });

  it('opens the card by Enter', async () => {
    signedIn();
    openCardDetail();
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    (await card()).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-1'),
    );
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
  });

  it('shows the board with the open card after a reload of the address', async () => {
    signedIn();
    openCardDetail();
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    expect(await card()).toBeInTheDocument();
  });

  it('closes the panel by Esc and puts the focus on the card', async () => {
    signedIn();
    openCardDetail();
    const { router } = renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));
    await waitFor(async () => expect(await card()).toHaveFocus());
  });

  it('moves the card to Review after the status is changed in the panel', async () => {
    const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
    const detail = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа', status: 'todo' });
    signedIn(issues);
    server.use(
      issueDetailIs(detail),
      issueUpdates(detail, (request) => {
        issues[0] = { ...issues[0]!, status: request.status ?? 'todo' };
      }),
    );
    renderWithProviders('/o/acme/p/TKT/board/issues/TKT-1');
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    const status = within(panel).getByText('Статус', { selector: 'dt' })
      .nextElementSibling as HTMLElement;
    await userEvent.click(within(status).getByRole('combobox'));
    await userEvent.click(await screen.findByRole('option', { name: 'Review' }));
    const review = await screen.findByRole('region', { name: /^Review/ });
    await waitFor(() => expect(within(review).getByText('Форма входа')).toBeInTheDocument());
  });

  it('opens the backlog from the empty state', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: null, issues: [] }),
      ),
      http.get('*/api/organizations/:orgId/projects/:key/backlog', () =>
        HttpResponse.json({ sections: [] }),
      ),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await screen.findByRole('link', { name: 'Спланировать' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('opens the panel of a card for a viewer', async () => {
    signedIn(undefined, VIEWER);
    openCardDetail();
    renderWithProviders('/o/acme/p/TKT/board');
    await userEvent.click(await card());
    expect(await screen.findByRole('dialog', { name: /TKT-1/ })).toBeInTheDocument();
  });
});
