import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogIs,
  backlogSectionsAre,
  labelsAre,
  makeSprint,
  makeSprintSection,
} from '@/test/issues';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import type { BacklogResponse, ProjectAccess } from '@takt/contracts';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const VIEWER: ProjectAccess = { role: 'viewer', scrumRole: null, permissions: ['view'] };

function signedIn(access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    projectMembersAre([]),
    labelsAre([]),
  );
}

const backlogSection: BacklogResponse['sections'][number] = { kind: 'backlog', issues: [] };

describe('PlannedSprintSections', () => {
  it('shows an empty planned sprint with its dates, totals and empty text', async () => {
    signedIn();
    server.use(
      backlogSectionsAre([
        makeSprintSection(
          makeSprint({ name: 'Спринт 1', startDate: '2027-01-04', endDate: '2027-01-17' }),
        ),
        backlogSection,
      ]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    const sprint = await screen.findByRole('region', { name: /Спринт 1/ });
    expect(sprint).toHaveTextContent('4–17 янв.');
    expect(sprint).toHaveTextContent('0 задач · 0 SP');
    expect(sprint).toHaveTextContent('В спринте пока нет задач');
  });

  it('lists the sections in the order of the response', async () => {
    signedIn();
    server.use(
      backlogSectionsAre([
        makeSprintSection(
          makeSprint({ name: 'Спринт 2', startDate: '2027-01-04', endDate: '2027-01-17' }),
        ),
        makeSprintSection(
          makeSprint({ name: 'Спринт 1', startDate: '2027-01-18', endDate: '2027-01-31' }),
        ),
        backlogSection,
      ]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    await screen.findByRole('region', { name: /Спринт 1/ });
    const names = screen
      .getAllByRole('region')
      .map((region) => region.getAttribute('aria-labelledby'));
    const headings = names.map((id) => document.getElementById(id ?? '')?.textContent ?? '');
    const order = headings.filter((text) => /Спринт|Бэклог/.test(text));
    expect(order[0]).toContain('Спринт 2');
    expect(order[1]).toContain('Спринт 1');
    expect(order[2]).toContain('Бэклог');
  });

  it('shows no sprint section in a project without sprints', async () => {
    signedIn();
    server.use(backlogIs([]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    await screen.findByRole('region', { name: 'Бэклог' });
    expect(screen.queryByRole('button', { name: /Спринт/ })).not.toBeInTheDocument();
  });

  it('shows the sections to a viewer without the create button', async () => {
    signedIn(VIEWER);
    server.use(
      backlogSectionsAre([makeSprintSection(makeSprint({ name: 'Спринт 1' })), backlogSection]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await screen.findByRole('region', { name: /Спринт 1/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать спринт' })).not.toBeInTheDocument();
  });

  describe('collapsing', () => {
    async function open() {
      signedIn();
      server.use(
        backlogSectionsAre([makeSprintSection(makeSprint({ name: 'Спринт 1' })), backlogSection]),
      );
      const { unmount } = renderWithProviders('/o/acme/p/TKT/backlog');
      return { header: await screen.findByRole('button', { name: /Спринт 1/ }), unmount };
    }

    it('starts expanded', async () => {
      const { header } = await open();
      expect(header).toHaveAttribute('aria-expanded', 'true');
    });

    it('collapses by a click on the header and keeps the totals', async () => {
      const { header } = await open();
      await userEvent.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'false');
      // `inert` is what hides the collapsed content from the keyboard and assistive technology.
      expect(screen.getByText('В спринте пока нет задач').closest('[inert]')).not.toBeNull();
      expect(
        within(screen.getByRole('region', { name: /Спринт 1/ })).getByText('0 задач · 0 SP'),
      ).toBeVisible();
    });

    it('expands again by a second click', async () => {
      const { header } = await open();
      await userEvent.click(header);
      await userEvent.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('В спринте пока нет задач').closest('[inert]')).toBeNull();
    });

    it('is expanded after a render again', async () => {
      const { header, unmount } = await open();
      await userEvent.click(header);
      expect(header).toHaveAttribute('aria-expanded', 'false');
      unmount();
      const again = await open();
      expect(again.header).toHaveAttribute('aria-expanded', 'true');
    });
  });
});
