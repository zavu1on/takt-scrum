import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { makeProject, projectKeysAre, projectsAre } from '@/test/projects';
import { backlogIs, myIssuesAre } from '@/test/issues';
import { activeSprintsAre } from '@/test/sprints';
import { incomingInvitationsAre } from '@/test/invitations';
import { createQueryClient } from '@/app/query-client';
import { http, HttpResponse } from 'msw';
import { setViewportWidth } from '@/test/viewport';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });

function signedIn() {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([]),
    backlogIs([]),
  );
}

describe('OrgSidebar on a wide screen', () => {
  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(1280);
  });
  afterEach(() => reset());

  it('shows the navigation with the current page marked', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    expect(within(nav).getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    const settings = within(nav).getByRole('link', { name: 'Настройки организации' });
    expect(settings).toHaveAttribute('href', '/o/acme/settings');
    expect(settings).not.toHaveAttribute('aria-current');
  });

  it('lists favorites first and then the other projects, with the create button', async () => {
    signedIn();
    server.use(
      projectsAre([
        makeProject({ key: 'TKT', name: 'Takt' }),
        makeProject({ key: 'WEB', name: 'Сайт', isFavorite: true }),
      ]),
    );
    renderWithProviders('/o/acme');
    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    const heading = await within(nav).findByRole('link', { name: 'Проекты' });
    expect(heading).toHaveAttribute('href', '/o/acme/projects');
    const links = await within(nav).findAllByRole('link', { name: /^(WEB|TKT)/ });
    expect(links.map((link) => link.textContent)).toEqual(['WEBСайт', 'TKTTakt']);
    expect(within(nav).getByRole('button', { name: '+ Проект' })).toBeInTheDocument();
  });

  it('shows ten of twelve projects and keeps the heading link to the full list', async () => {
    signedIn();
    const keys = ['AA', 'AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL'];
    server.use(projectsAre(keys.map((key) => makeProject({ key, name: `Project ${key}` }))));
    renderWithProviders('/o/acme');
    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    await within(nav).findByRole('link', { name: /Project AA/ });
    expect(within(nav).getAllByRole('link', { name: /Project / })).toHaveLength(10);
    expect(within(nav).getByRole('link', { name: 'Проекты' })).toHaveAttribute(
      'href',
      '/o/acme/projects',
    );
  });

  it('closes the «Новый проект» dialog when the organization changes', async () => {
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta' });
    signedIn();
    server.use(
      organizationsAre([acme, beta]),
      http.get('*/api/organizations/:orgId', ({ params }) =>
        HttpResponse.json(makeOrganizationDetail(params.orgId === acme.id ? acme : beta)),
      ),
      projectsAre([makeProject()]),
      projectKeysAre(),
      myIssuesAre([]),
      activeSprintsAre([]),
      // The header and the home of the page ask for these too.
      incomingInvitationsAre([]),
      http.get('*/api/organizations/:orgId/members', () => HttpResponse.json([])),
    );
    const user = userEvent.setup();
    // The client of the app keeps the data of Beta, so it is there at once when the user goes back.
    const { router } = renderWithProviders('/o/beta', { queryClient: createQueryClient() });
    await screen.findByRole('button', { name: '+ Проект' });
    await act(() => router.navigate('/o/acme'));
    await user.click(await screen.findByRole('button', { name: '+ Проект' }));
    expect(await screen.findByRole('dialog', { name: 'Новый проект' })).toBeInTheDocument();

    await act(() => router.navigate(-1));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Beta', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('marks the current project', async () => {
    signedIn();
    server.use(projectsAre([makeProject({ key: 'TKT', name: 'Takt' })]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    expect(await within(nav).findByRole('link', { name: /Takt/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('has no create button for a member when the organization forbids it', async () => {
    const member = { ...acme, role: 'member' as const };
    server.use(
      meAs(makeUser()),
      organizationsAre([member]),
      visitsAccepted(),
      organizationDetailIs(makeOrganizationDetail(member, { membersCanCreateProjects: false })),
      projectsAre([makeProject({ key: 'TKT', name: 'Takt' })]),
    );
    renderWithProviders('/o/acme');
    const nav = await screen.findByRole('navigation', { name: 'Организация' });
    await within(nav).findByRole('link', { name: /Takt/ });
    expect(within(nav).queryByRole('button', { name: '+ Проект' })).not.toBeInTheDocument();
  });

  it('opens the new project dialog from the create button', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    await userEvent.click(await screen.findByRole('button', { name: '+ Проект' }));
    expect(await screen.findByRole('dialog', { name: 'Новый проект' })).toBeInTheDocument();
  });

  it('has no menu button in the header', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    await screen.findByRole('navigation', { name: 'Организация' });
    expect(screen.queryByRole('button', { name: 'Меню' })).not.toBeInTheDocument();
  });

  it.each(['/onboarding', '/me/profile'])('is absent on %s', async (path) => {
    signedIn();
    renderWithProviders(path);
    await screen.findByRole('link', { name: 'Takt' });
    expect(screen.queryByRole('navigation', { name: 'Организация' })).not.toBeInTheDocument();
  });
});

describe('OrgSidebar on a narrow screen', () => {
  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(390);
  });
  afterEach(() => reset());

  it('is hidden until the menu button of the header opens it over the page', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    const button = await screen.findByRole('button', { name: 'Меню' });
    expect(screen.queryByRole('navigation', { name: 'Организация' })).not.toBeInTheDocument();

    await userEvent.click(button);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('link', { name: 'Настройки организации' })).toBeInTheDocument();
  });

  it('closes after a navigation item is chosen', async () => {
    signedIn();
    server.use(organizationDetailIs(makeOrganizationDetail(acme)));
    const { router } = renderWithProviders('/o/acme');
    await userEvent.click(await screen.findByRole('button', { name: 'Меню' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('link', { name: 'Настройки организации' }));

    // The settings address redirects to its first section, which loads the organization.
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/settings/general'));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes after a project is chosen, even the current one', async () => {
    signedIn();
    server.use(projectsAre([makeProject({ key: 'TKT', name: 'Takt' })]));
    const { router } = renderWithProviders('/o/acme');
    await userEvent.click(await screen.findByRole('button', { name: 'Меню' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(await within(dialog).findByRole('link', { name: /Takt/ }));
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
    await vi.waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: 'Навигация по организации' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('closes on Escape', async () => {
    signedIn();
    renderWithProviders('/o/acme');
    await userEvent.click(await screen.findByRole('button', { name: 'Меню' }));
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each(['/onboarding', '/me/profile'])('has no menu button on %s', async (path) => {
    signedIn();
    renderWithProviders(path);
    await screen.findByRole('link', { name: 'Takt' });
    expect(screen.queryByRole('button', { name: 'Меню' })).not.toBeInTheDocument();
  });

  it('has no menu button on the wizard step of a known organization', async () => {
    signedIn();
    renderWithProviders('/onboarding/new/acme/colleagues');
    await screen.findByText('Шаг 2 из 3. Коллеги');
    expect(screen.queryByRole('button', { name: 'Меню' })).not.toBeInTheDocument();
  });
});
