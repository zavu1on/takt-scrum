import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { myIssuesAre, backlogIs, labelsAre } from '@/test/issues';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { activeSprintsAre } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

// The code of the backlog page cannot be loaded until `code.available` is set.
const code = vi.hoisted(() => ({ available: false }));
vi.mock('@/pages/project-backlog', async (importOriginal) => {
  if (!code.available) throw new Error('Failed to fetch dynamically imported module');
  return importOriginal();
});
// The code of the projects page is never there. The mock above does not suit the tests of the tab
// title: once a test has loaded the backlog page, the module stays loaded.
vi.mock('@/pages/projects', () => {
  throw new Error('Failed to fetch dynamically imported module');
});

const PROJECTS = '/o/acme/projects';
const BACKLOG = '/o/acme/p/TKT/backlog';
const reload = vi.fn<() => void>();

/** Anna and the project `TKT` of the organization `acme`. */
function signedIn() {
  const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
  const tkt = makeProject({ key: 'TKT', name: 'Takt' });
  server.use(
    meAs(makeUser({ name: 'Анна' })),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt),
    projectVisitsAccepted(),
    projectMembersAre([]),
    labelsAre([]),
    backlogIs([]),
    myIssuesAre([]),
    activeSprintsAre([]),
  );
}

beforeEach(() => {
  code.available = false;
  vi.stubGlobal('location', { ...window.location, reload });
  signedIn();
});
afterEach(() => {
  reload.mockReset();
  vi.unstubAllGlobals();
});

describe('a page whose code cannot be loaded', () => {
  it('explains it and offers to reload the page', async () => {
    const { router } = renderWithProviders('/o/acme');
    await screen.findByRole('heading', { level: 1, name: 'Acme' });

    await act(() => router.navigate(BACKLOG));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Не удалось загрузить страницу' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Обновить страницу' })).toBeInTheDocument();
    expect(screen.queryByText(/dynamically imported|mock/i)).not.toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
  });

  it('opens the same address once the user reloads and the code is there', async () => {
    const { router, unmount } = renderWithProviders('/o/acme');
    await screen.findByRole('heading', { level: 1, name: 'Acme' });
    await act(() => router.navigate(BACKLOG));
    const button = await screen.findByRole('button', { name: 'Обновить страницу' });
    code.available = true;

    await userEvent.click(button);

    expect(reload).toHaveBeenCalledOnce();
    expect(router.state.location.pathname).toBe(BACKLOG);
    // jsdom cannot reload, so this is what the browser does next: the app starts again at the address.
    unmount();
    renderWithProviders(router.state.location.pathname);
    expect(await screen.findByRole('region', { name: 'Бэклог' })).toBeInTheDocument();
  });
});

async function openOrganizationHome(locale: 'ru' | 'en' = 'ru') {
  // The language of the profile wins over the choice of the browser.
  server.use(meAs(makeUser({ locale })));
  // jsdom keeps the title between tests.
  document.title = '';
  const rendered = renderWithProviders('/o/acme', { locale });
  await screen.findByRole('heading', { level: 1, name: 'Acme' });
  await waitFor(() => expect(document.title).toBe('Acme · Takt'));
  return rendered;
}

describe('the tab title of the error page', () => {
  it('follows a page that could not be loaded, and the page opened after it', async () => {
    const { router } = await openOrganizationHome();

    await act(() => router.navigate(PROJECTS));
    await screen.findByRole('heading', { level: 1, name: 'Не удалось загрузить страницу' });

    expect(document.title).toBe('Не удалось загрузить страницу · Takt');

    await act(() => router.navigate('/o/acme'));

    await waitFor(() => expect(document.title).toBe('Acme · Takt'));
  });

  it('is in the language of the interface', async () => {
    const { router } = await openOrganizationHome('en');

    await act(() => router.navigate(PROJECTS));
    await screen.findByRole('heading', { level: 1, name: 'The page could not be loaded' });

    expect(document.title).toBe('The page could not be loaded · Takt');
  });

  it.each([
    ['ru', 'Что-то пошло не так'],
    ['en', 'Something went wrong'],
  ] as const)('names any other error (%s)', async (locale, heading) => {
    const { router } = await openOrganizationHome(locale);
    // The guest pages ask for the session first, and this answer breaks their loader.
    server.use(http.get('*/api/me', () => new HttpResponse(null, { status: 500 })));

    await act(() => router.navigate('/login'));
    await screen.findByRole('heading', { level: 1, name: heading });

    expect(document.title).toBe(`${heading} · Takt`);
  });
});
