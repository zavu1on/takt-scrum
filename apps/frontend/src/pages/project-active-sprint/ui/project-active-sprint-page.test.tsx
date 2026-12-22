import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { backlogIs, boardSprintIs, labelsAre, makeSprint } from '@/test/issues';
import {
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function signedIn() {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt),
    projectVisitsAccepted(),
    projectMembersAre([]),
    labelsAre([]),
    backlogIs([]),
  );
}

describe('ProjectActiveSprintPage', () => {
  it('replaces the address with the number of the active sprint', async () => {
    signedIn();
    const sprint = makeSprint({ name: 'Спринт 3', number: 3, status: 'active' });
    server.use(boardSprintIs(sprint), sprintOverviewIs({ ...makeSprintOverview(), sprint }));
    const { router } = renderWithProviders('/o/acme/p/TKT/backlog');
    await screen.findByRole('region', { name: 'Бэклог' });

    await act(() => router.navigate('/o/acme/p/TKT/sprints/active'));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/3'));
    expect(await screen.findByRole('heading', { name: 'Спринт 3' })).toBeInTheDocument();
    await act(() => router.navigate(-1));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('shows «Нет активного спринта» with the link to the backlog', async () => {
    signedIn();
    server.use(boardSprintIs(null));
    const { router } = renderWithProviders('/o/acme/p/TKT/sprints/active');

    expect(await screen.findByText('Нет активного спринта')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Спланировать' })).toHaveAttribute(
      'href',
      '/o/acme/p/TKT/backlog',
    );
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/active');
  });

  it('shows a skeleton while the board loads for the first time', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', async () => {
        await delay('infinite');
        return HttpResponse.json({ sprint: null, issues: [] });
      }),
    );
    const { container } = renderWithProviders('/o/acme/p/TKT/sprints/active');
    await screen.findByRole('heading', { level: 1, name: 'TKT · Takt' });

    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(screen.queryByText('Нет активного спринта')).not.toBeInTheDocument();
  });

  it('offers to retry when the board does not load', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
      ),
    );
    renderWithProviders('/o/acme/p/TKT/sprints/active');
    const retry = await screen.findByRole('button', { name: 'Повторить' });
    expect(screen.getByText('Не удалось загрузить спринт')).toBeInTheDocument();

    server.use(boardSprintIs(null));
    await userEvent.click(retry);

    expect(await screen.findByText('Нет активного спринта')).toBeInTheDocument();
  });
});
