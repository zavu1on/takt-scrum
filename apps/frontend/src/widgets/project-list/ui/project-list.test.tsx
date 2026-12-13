import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { backlogIs } from '@/test/issues';
import { favoriteAccepted, makeProject, projectsAre } from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });

function signedIn() {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    backlogIs([]),
  );
}

const tkt = makeProject({ key: 'TKT', name: 'Takt', description: 'Наш продукт' });
const web = makeProject({ key: 'WEB', name: 'Сайт', isFavorite: true });
const old = makeProject({ key: 'OLD', name: 'Старый', archivedAt: '2025-01-01T00:00:00.000Z' });

async function list(name?: string) {
  return screen.findByRole('tabpanel', { name });
}

describe('ProjectList', () => {
  it('opens the «Недавние» tab with the projects in the order of the server', async () => {
    signedIn();
    server.use(projectsAre([tkt, web, old]));
    renderWithProviders('/o/acme/projects');
    expect(
      await screen.findByRole('tab', { name: 'Недавние', selected: true }),
    ).toBeInTheDocument();
    const panel = await list();
    const links = await within(panel).findAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/o/acme/p/TKT/backlog',
      '/o/acme/p/WEB/backlog',
    ]);
    expect(within(panel).getByText('Наш продукт')).toBeInTheDocument();
    expect(within(panel).queryByText('Старый')).not.toBeInTheDocument();
  });

  it('shows only favorites on «Избранные» and keeps the tab in the address', async () => {
    signedIn();
    server.use(projectsAre([tkt, web, old]));
    const { router } = renderWithProviders('/o/acme/projects');
    await userEvent.click(await screen.findByRole('tab', { name: 'Избранные' }));
    expect(router.state.location.search).toBe('?tab=favorites');
    const panel = await list('Избранные');
    expect(await within(panel).findByText('Сайт')).toBeInTheDocument();
    expect(within(panel).queryByText('Takt')).not.toBeInTheDocument();
  });

  it('opens the tab named in the address and shows only archived projects on «Архивные»', async () => {
    signedIn();
    server.use(projectsAre([tkt, web, old]));
    renderWithProviders('/o/acme/projects?tab=archived');
    expect(
      await screen.findByRole('tab', { name: 'Архивные', selected: true }),
    ).toBeInTheDocument();
    const panel = await list('Архивные');
    expect(await within(panel).findByText('Старый')).toBeInTheDocument();
    expect(within(panel).queryByText('Takt')).not.toBeInTheDocument();
  });

  it('presses the star in a row and moves the project to «Избранные» without opening it', async () => {
    signedIn();
    let current = [tkt];
    server.use(
      http.get('*/api/organizations/:orgId/projects', () => HttpResponse.json(current)),
      ...favoriteAccepted((key, isFavorite) => {
        current = current.map((project) =>
          project.key === key ? { ...project, isFavorite } : project,
        );
      }),
    );
    const { router } = renderWithProviders('/o/acme/projects');
    await userEvent.click(await screen.findByRole('button', { name: 'Добавить в избранное' }));
    expect(
      await screen.findByRole('button', { name: 'Убрать из избранного', pressed: true }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/projects');
    await userEvent.click(screen.getByRole('tab', { name: 'Избранные' }));
    expect(await within(await list('Избранные')).findByText('Takt')).toBeInTheDocument();
  });

  it('opens the backlog of a project from its row', async () => {
    signedIn();
    server.use(projectsAre([tkt]));
    const { router } = renderWithProviders('/o/acme/projects');
    await userEvent.click(await within(await list()).findByRole('link', { name: /Takt/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
  });

  it('shows a skeleton while the projects load', async () => {
    signedIn();
    server.use(http.get('*/api/organizations/:orgId/projects', () => new Promise(() => {})));
    renderWithProviders('/o/acme/projects');
    const panel = await list();
    expect(panel).toHaveAttribute('aria-busy', 'true');
  });

  it('shows an error with «Повторить» that loads the projects again', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects', () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
      ),
    );
    renderWithProviders('/o/acme/projects');
    const alert = await screen.findByRole('alert');
    server.use(projectsAre([tkt]));
    await userEvent.click(within(alert).getByRole('button', { name: 'Повторить' }));
    expect(await within(await list()).findByRole('link', { name: /Takt/ })).toBeInTheDocument();
  });

  describe('empty states', () => {
    it('invites to create the first project in an organization without projects', async () => {
      signedIn();
      server.use(projectsAre([]));
      renderWithProviders('/o/acme/projects');
      expect(await screen.findByText('Проектов пока нет')).toBeInTheDocument();
      expect(screen.getAllByRole('button', { name: 'Создать проект' })).toHaveLength(1);
    });

    it('asks to star a project on «Избранные» without favorites', async () => {
      signedIn();
      server.use(projectsAre([tkt]));
      renderWithProviders('/o/acme/projects?tab=favorites');
      expect(
        await screen.findByText('Отметьте проект звёздочкой, чтобы он появился здесь'),
      ).toBeInTheDocument();
    });

    it('says there are no archived projects', async () => {
      signedIn();
      server.use(projectsAre([tkt]));
      renderWithProviders('/o/acme/projects?tab=archived');
      expect(await screen.findByText('Архивных проектов нет')).toBeInTheDocument();
    });
  });
});
