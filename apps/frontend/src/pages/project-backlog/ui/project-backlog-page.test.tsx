import { screen } from '@testing-library/react';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { backlogIs, makeIssue } from '@/test/issues';
import { makeProject, projectDetailIs, projectsAre, projectVisitsAccepted } from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

describe('ProjectBacklogPage', () => {
  it('shows the backlog section under the project header', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([acme]),
      visitsAccepted(),
      organizationDetailIs(makeOrganizationDetail(acme)),
      projectsAre([tkt]),
      projectDetailIs(tkt),
      projectVisitsAccepted(),
      backlogIs([makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход', storyPoints: 5 })]),
    );
    const { router } = renderWithProviders('/o/acme/p/TKT');
    expect(await screen.findByRole('region', { name: 'Бэклог' })).toBeInTheDocument();
    expect(await screen.findByText('Падает вход')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });
});
