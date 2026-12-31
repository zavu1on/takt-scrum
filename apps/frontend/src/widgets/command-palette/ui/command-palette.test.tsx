import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { commentsAre } from '@/test/comments';
import {
  backlogIs,
  boardSprintIs,
  issueDetailIs,
  issueSearchFails,
  issueSearchIs,
  makeSearchResult,
  labelsAre,
  makeIssue,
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
  projectKeysAre,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { activeSprintsAre, makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const web = makeProject({ key: 'WEB', name: 'Сайт' });
const activeSprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });

let reset: () => void;
beforeEach(() => {
  reset = setViewportWidth(1280);
});
afterEach(() => reset());

function openAt(route: string, projects = [tkt], access = LEAD_ACCESS) {
  server.use(
    meAs(makeUser({ name: 'Анна' })),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre(projects),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
    projectMembersAre([]),
    projectKeysAre({}),
    labelsAre([]),
    backlogIs([]),
    boardSprintIs(activeSprint),
    sprintOverviewIs(makeSprintOverview()),
    commentsAre([]),
    myIssuesAre([]),
    activeSprintsAre([]),
    http.get('*/api/organizations/:orgId/members', () => HttpResponse.json([])),
  );
  return renderWithProviders(route);
}

const trigger = () => screen.findByRole('button', { name: 'Командная палитра' });
const palette = () => screen.findByRole('dialog', { name: 'Командная палитра' });
const field = async () => within(await palette()).getByRole('combobox');

/** The header has the button once the organization is known, so a press is not lost. */
async function pressPalette() {
  await trigger();
  await userEvent.keyboard('{Control>}k{/Control}');
}

describe('opening the command palette', () => {
  it('opens on Ctrl+K with the focus in its empty field', async () => {
    openAt('/o/acme/p/TKT/board');
    await pressPalette();

    const input = await field();
    expect(input).toHaveFocus();
    expect(input).toHaveValue('');
  });

  it('opens with the button of the header', async () => {
    openAt('/o/acme');
    await userEvent.click(await trigger());

    expect(await field()).toHaveFocus();
  });

  it('has the button next to the search, with the keys of the combination', async () => {
    openAt('/o/acme/projects');

    const button = await trigger();
    expect(button).toHaveTextContent('Ctrl K');
    expect(button).toHaveAttribute('aria-keyshortcuts', 'Control+K');
    expect(screen.getByRole('combobox', { name: 'Поиск задач' })).toBeInTheDocument();
  });

  it('names the button from its content, so the keys on it do not contradict the name', async () => {
    openAt('/o/acme/projects');

    const button = await trigger();
    expect(button).toHaveAccessibleName('Командная палитра');
    // An `aria-label` that does not contain the visible «Ctrl K» breaks WCAG 2.5.3.
    expect(button).not.toHaveAttribute('aria-label');
  });

  it('opens from the search field and hides its list, the text stays', async () => {
    server.use(issueSearchIs([makeSearchResult({ key: 'TKT-1', title: 'Падает вход' })]));
    openAt('/o/acme/projects');
    await trigger();
    const search = screen.getByRole('combobox', { name: 'Поиск задач' });
    await userEvent.type(search, 'вход');
    await screen.findByRole('option', { name: /TKT-1/ });

    await userEvent.keyboard('{Control>}k{/Control}');

    expect(await field()).toHaveFocus();
    await waitFor(() =>
      expect(screen.queryByRole('option', { name: /TKT-1/ })).not.toBeInTheDocument(),
    );
    expect(search).toHaveValue('вход');
  });

  it('stays closed while another dialog is open', async () => {
    openAt('/o/acme/projects');
    await userEvent.click(await screen.findByRole('button', { name: 'Создать проект' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый проект' });

    await userEvent.keyboard('{Control>}k{/Control}');

    expect(screen.getAllByRole('dialog')).toEqual([dialog]);
  });

  it('stays closed during a drag with the keyboard, and so does «N»', async () => {
    openAt('/o/acme/p/TKT/backlog');
    // After the handlers of `openAt`, so these rows win.
    server.use(backlogIs([makeIssue({ key: 'TKT-1', title: 'Форма входа' })]));
    const handle = await screen.findByRole('button', { name: 'Переместить TKT-1' });
    await trigger();
    handle.focus();
    await userEvent.keyboard(' ');
    await waitFor(() => expect(handle).toHaveAttribute('aria-pressed', 'true'));

    await userEvent.keyboard('n{Control>}k{/Control}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
    expect(handle).toHaveAttribute('aria-pressed', 'true');
    await userEvent.keyboard('{Escape}');
  });

  it('is not on the profile page', async () => {
    openAt('/me/profile');
    await screen.findByRole('heading', { level: 2, name: 'Профиль' });
    await userEvent.keyboard('{Control>}k{/Control}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Командная палитра' })).not.toBeInTheDocument();
  });
});

const group = async (name: string) => within(await palette()).getByRole('group', { name });
const queryGroup = async (name: string) => within(await palette()).queryByRole('group', { name });
const names = (element: HTMLElement) =>
  within(element)
    .getAllByRole('option')
    .map((option) => option.textContent);
const selected = async () => within(await palette()).getByRole('option', { selected: true });

describe('sections in the command palette', () => {
  it('lists the sections of the current project and of the organization', async () => {
    openAt('/o/acme/p/TKT/board');
    await pressPalette();

    expect(names(await group('Текущий проект'))).toEqual([
      'Бэклог',
      'Доска',
      'Спринт',
      'Отчёты',
      'Настройки проекта',
    ]);
    expect(names(await group('Разделы'))).toEqual(['Главная', 'Проекты', 'Настройки организации']);
    expect(await selected()).toHaveTextContent('Новая задача');
  });

  it.each([
    ['Бэклог', '/o/acme/p/TKT/backlog'],
    ['Доска', '/o/acme/p/TKT/board'],
    // The tab of the active sprint leads on to the sprint itself.
    ['Спринт', '/o/acme/p/TKT/sprints/1'],
    ['Отчёты', '/o/acme/p/TKT/reports'],
    ['Настройки проекта', '/o/acme/p/TKT/settings'],
    ['Главная', '/o/acme'],
    ['Проекты', '/o/acme/projects'],
    ['Настройки организации', '/o/acme/settings/general'],
  ])('leads with «%s» to %s and closes', async (command, path) => {
    const { router } = openAt('/o/acme/p/TKT/board');
    await screen.findByRole('heading', { name: 'Спринт 1' });
    await pressPalette();

    await userEvent.click(within(await palette()).getByRole('option', { name: command }));

    expect(screen.queryByRole('dialog', { name: 'Командная палитра' })).not.toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  });

  it('moves the choice with the arrows and runs it on Enter', async () => {
    const { router } = openAt('/o/acme/p/TKT/backlog');
    await pressPalette();
    await within(await palette()).findByRole('option', { name: 'Новая задача' });
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(await selected()).toHaveTextContent('Доска');

    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));
    expect(screen.queryByRole('dialog', { name: 'Командная палитра' })).not.toBeInTheDocument();
  });

  it('has no current project outside a project', async () => {
    openAt('/o/acme');
    await pressPalette();

    expect(await queryGroup('Текущий проект')).not.toBeInTheDocument();
  });

  it('has no current project that does not exist', async () => {
    openAt('/o/acme/p/ZZZ/board');
    await screen.findByRole('heading', { name: 'Проект не найден' });
    await pressPalette();

    expect(await queryGroup('Текущий проект')).not.toBeInTheDocument();
  });
});

describe('the filter of the command palette', () => {
  it('leaves the matching commands and chooses the first one', async () => {
    const { router } = openAt('/o/acme/p/TKT/backlog');
    await pressPalette();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');

    await userEvent.type(await field(), 'настрой');

    expect(names(await group('Текущий проект'))).toEqual(['Настройки проекта']);
    expect(names(await group('Разделы'))).toEqual(['Настройки организации']);
    expect(await selected()).toHaveTextContent('Настройки проекта');

    await userEvent.clear(await field());
    await userEvent.type(await field(), 'дос{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board'));
  });

  it('hides a group without a match', async () => {
    openAt('/o/acme/p/TKT/backlog');
    await pressPalette();

    await userEvent.type(await field(), 'спринт');

    expect(await queryGroup('Разделы')).not.toBeInTheDocument();
  });
});

const paletteDialog = () => screen.queryByRole('dialog', { name: 'Командная палитра' });

describe('closing the command palette', () => {
  it('closes on Esc and keeps the card of the issue with the focus in it', async () => {
    server.use(issueDetailIs(makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' })));
    const { router } = openAt('/o/acme/p/TKT/board/issues/TKT-1');
    const card = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(card).findByRole('heading', { level: 2, name: 'Форма входа' });
    await waitFor(() => expect(card).toContainElement(document.activeElement as HTMLElement));
    await pressPalette();
    await field();

    await userEvent.keyboard('{Escape}');

    expect(paletteDialog()).not.toBeInTheDocument();
    await waitFor(() => expect(card).toContainElement(document.activeElement as HTMLElement));
    expect(card).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board/issues/TKT-1');
  });

  // Right after it opens, the card under the palette can still take `Esc` and prevent its default,
  // so the layer of the palette does not close it.
  it('closes on an Esc whose default is already prevented and gives the focus back', async () => {
    openAt('/o/acme/p/TKT/backlog');
    const tab = await screen.findByRole('link', { name: 'Доска' });
    await trigger();
    tab.focus();
    await userEvent.keyboard('{Control>}k{/Control}');
    await field();
    const prevent = (event: KeyboardEvent) => {
      if (event.key === 'Escape') event.preventDefault();
    };
    window.addEventListener('keydown', prevent, { capture: true });

    await userEvent.keyboard('{Escape}');
    window.removeEventListener('keydown', prevent, { capture: true });

    expect(paletteDialog()).not.toBeInTheDocument();
    await waitFor(() => expect(tab).toHaveFocus());
  });

  it('closes on the second Ctrl+K and opens again with an empty field', async () => {
    openAt('/o/acme/p/TKT/backlog');
    await pressPalette();
    await userEvent.type(await field(), 'дос');

    await userEvent.keyboard('{Control>}k{/Control}');
    expect(paletteDialog()).not.toBeInTheDocument();
    await userEvent.keyboard('{Control>}k{/Control}');

    expect(await field()).toHaveValue('');
  });

  it('gives the focus back to where it was, also after a click outside', async () => {
    openAt('/o/acme/p/TKT/backlog');
    const tab = await screen.findByRole('link', { name: 'Доска' });
    await trigger();
    tab.focus();
    await userEvent.keyboard('{Control>}k{/Control}');
    await field();

    await userEvent.click(document.querySelector('[data-slot="dialog-overlay"]')!);

    expect(paletteDialog()).not.toBeInTheDocument();
    await waitFor(() => expect(tab).toHaveFocus());
  });

  it('gives the focus to its button when the previous element is gone', async () => {
    reset();
    reset = setViewportWidth(390);
    openAt('/o/acme');
    await trigger();
    await userEvent.click(screen.getByRole('button', { name: 'Поиск задач' }));
    expect(screen.getByRole('combobox', { name: 'Поиск задач' })).toHaveFocus();
    await userEvent.keyboard('{Control>}k{/Control}');
    await field();

    await userEvent.keyboard('{Escape}');

    const button = await trigger();
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('closes on «Back» and stays closed on «Forward»', async () => {
    const { router } = openAt('/o/acme');
    await trigger();
    await act(() => router.navigate('/o/acme/projects'));
    await pressPalette();
    await field();

    await act(() => router.navigate(-1));
    await waitFor(() => expect(paletteDialog()).not.toBeInTheDocument());
    await act(() => router.navigate(1));

    expect(router.state.location.pathname).toBe('/o/acme/projects');
    expect(paletteDialog()).not.toBeInTheDocument();
  });
});

describe('projects in the command palette', () => {
  it('finds a project by its key and opens its backlog', async () => {
    const { router } = openAt('/o/acme/p/TKT/board', [tkt, web]);
    await pressPalette();

    await userEvent.type(await field(), 'web');

    expect(names(await group('Проекты'))).toEqual(['WEBСайт']);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/WEB/backlog'));
  });

  it('finds a project by its name', async () => {
    const { router } = openAt('/o/acme/p/TKT/board', [tkt, web]);
    await pressPalette();
    await group('Проекты');

    await userEvent.type(await field(), 'сай{Enter}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/WEB/backlog'));
  });

  it('shows five projects without a text, every matching one with it and no archived one', async () => {
    const active = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      makeProject({ key: `P${n}`, name: `Проект ${n}` }),
    );
    const archived = makeProject({
      key: 'OLD',
      name: 'Старьё',
      archivedAt: '2026-01-01T00:00:00.000Z',
    });
    openAt('/o/acme', [...active, archived]);
    await pressPalette();

    // The server sends the recently opened projects first.
    expect(names(await group('Проекты'))).toEqual([
      'P1Проект 1',
      'P2Проект 2',
      'P3Проект 3',
      'P4Проект 4',
      'P5Проект 5',
    ]);

    await userEvent.type(await field(), 'проект 7');
    expect(names(await group('Проекты'))).toEqual(['P7Проект 7']);

    await userEvent.clear(await field());
    await userEvent.type(await field(), 'старь');
    expect(within(await palette()).queryAllByRole('option')).toEqual([]);
  });

  it('marks the list as busy while the projects load', async () => {
    openAt('/o/acme');
    server.use(http.get('*/api/organizations/:orgId/projects', () => delay('infinite')));
    await pressPalette();

    expect((await palette()).querySelector('[aria-busy="true"]')).toBeInTheDocument();
  });

  it('keeps the other commands when the projects do not load', async () => {
    const { router } = openAt('/o/acme');
    server.use(
      http.get(
        '*/api/organizations/:orgId/projects',
        () => new HttpResponse(null, { status: 500 }),
      ),
    );
    await pressPalette();

    expect(await within(await palette()).findByRole('alert')).toHaveTextContent(
      'Не удалось загрузить проекты',
    );
    await userEvent.click(
      within(await palette()).getByRole('option', { name: 'Настройки организации' }),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/settings/general'));
  });
});

describe('organizations in the command palette', () => {
  const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta' });
  const bet = makeProject({ key: 'BET', name: 'Бета-проект' });

  it('has no group of organizations with one organization', async () => {
    openAt('/o/acme');
    await pressPalette();
    await group('Проекты');

    expect(await queryGroup('Организации')).not.toBeInTheDocument();
  });

  it('switches to another organization and shows its projects', async () => {
    const { router } = openAt('/o/acme');
    server.use(
      organizationsAre([acme, beta]),
      organizationDetailIs(makeOrganizationDetail(beta)),
      http.get('*/api/organizations/:orgId/projects', ({ params }) =>
        HttpResponse.json(params.orgId === beta.id ? [bet] : [tkt]),
      ),
    );
    await pressPalette();
    // The logo with the initials is hidden, so the rows are read by their accessible names.
    expect(within(await group('Организации')).getAllByRole('option')).toHaveLength(1);
    within(await group('Организации')).getByRole('option', { name: 'Beta' });

    await userEvent.type(await field(), 'beta{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/beta'));
    await waitFor(() => expect(mainArea()).toHaveFocus());
    await pressPalette();

    await waitFor(async () => expect(names(await group('Проекты'))).toEqual(['BETБета-проект']));
    expect(within(await group('Организации')).getAllByRole('option')).toHaveLength(1);
    within(await group('Организации')).getByRole('option', { name: 'Acme' });
  });
});

const newIssueField = () => screen.findByRole('textbox', { name: 'Новая задача' });
/** The command shows once the access to the project is known. */
const newIssueCommand = async () =>
  within(await palette()).findByRole('option', { name: 'Новая задача' });

describe('a new issue from the command palette', () => {
  it('opens the backlog with the field focused from the board, with Ctrl+K and Enter', async () => {
    const { router } = openAt('/o/acme/p/TKT/board');
    await pressPalette();
    await newIssueCommand();

    await userEvent.keyboard('{Enter}');

    expect(await newIssueField()).toHaveFocus();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('keeps the filter of the backlog', async () => {
    const { router } = openAt('/o/acme/p/TKT/backlog?type=bug');
    await pressPalette();

    await userEvent.click(await newIssueCommand());

    expect(await newIssueField()).toHaveFocus();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
    expect(router.state.location.search).toBe('?type=bug');
  });

  it('asks for a project outside a project', async () => {
    const { router } = openAt('/o/acme');
    await pressPalette();
    await userEvent.click(await newIssueCommand());

    const dialog = await screen.findByRole('dialog', { name: 'Выберите проект' });
    expect(paletteDialog()).not.toBeInTheDocument();
    await settle();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await userEvent.click(await within(dialog).findByRole('option', { name: /Takt/ }));

    expect(await newIssueField()).toHaveFocus();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('gives the focus back to where it was before the palette when that dialog closes', async () => {
    openAt('/o/acme');
    await trigger();
    const link = await screen.findByRole('link', { name: 'Проекты' });
    link.focus();
    await userEvent.keyboard('{Control>}k{/Control}');
    await userEvent.click(await newIssueCommand());
    await screen.findByRole('dialog', { name: 'Выберите проект' });

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(link).toHaveFocus());
  });

  it('is not offered to a viewer of the project', async () => {
    openAt('/o/acme/p/TKT/board', [tkt], {
      role: 'viewer',
      scrumRole: null,
      permissions: ['view'],
    });
    await screen.findByRole('heading', { name: 'Спринт 1' });
    await pressPalette();

    const commands = names(await group('Текущий проект'));
    expect(commands).toContain('Бэклог');
    expect(commands).toContain('Отчёты');
    expect(await queryGroup('Действия')).not.toBeInTheDocument();
  });
});

describe('a held Ctrl+K', () => {
  it('does not reach the browser and does not close the palette', async () => {
    openAt('/o/acme');
    await pressPalette();
    const input = await field();

    const notPrevented = fireEvent.keyDown(input, {
      key: 'k',
      code: 'KeyK',
      ctrlKey: true,
      repeat: true,
    });

    expect(notPrevented).toBe(false);
    expect(paletteDialog()).toBeInTheDocument();
  });
});

/** `GET` and `PATCH /api/me` of a profile that keeps the saved theme, like the server does. */
function profileWith(theme: 'light' | 'dark' | 'system') {
  let user = makeUser({ name: 'Анна', theme });
  return [
    http.get('*/api/me', () => HttpResponse.json(user)),
    http.patch('*/api/me', async ({ request }) => {
      user = { ...user, ...((await request.json()) as Partial<typeof user>) };
      return HttpResponse.json(user);
    }),
  ];
}

const themeCommand = async (name: string) => within(await palette()).findByRole('option', { name });

describe('the theme in the command palette', () => {
  it('turns dark, saves it and marks it after a reload', async () => {
    const first = openAt('/o/acme/projects');
    server.use(...profileWith('light'));
    await pressPalette();
    expect(await themeCommand('Светлая тема')).toHaveAttribute('aria-checked', 'true');

    await userEvent.click(await themeCommand('Тёмная тема'));

    await waitFor(() => expect(document.documentElement).toHaveClass('dark'));
    expect(paletteDialog()).not.toBeInTheDocument();
    await waitFor(() => expect(first.queryClient.isMutating()).toBe(0));
    first.unmount();
    document.documentElement.classList.remove('dark');

    const second = renderWithProviders('/o/acme/projects');
    await pressPalette();

    expect(document.documentElement).toHaveClass('dark');
    expect(await themeCommand('Тёмная тема')).toHaveAttribute('aria-checked', 'true');
    expect(await themeCommand('Светлая тема')).toHaveAttribute('aria-checked', 'false');
    expect(second.router.state.location.pathname).toBe('/o/acme/projects');
  });

  it('returns the old theme and tells about it when the server refuses', async () => {
    openAt('/o/acme/projects');
    server.use(
      meAs(makeUser({ name: 'Анна', theme: 'light' })),
      http.patch('*/api/me', () => new HttpResponse(null, { status: 500 })),
    );
    await pressPalette();

    await userEvent.click(await themeCommand('Тёмная тема'));

    expect(await screen.findByText('Не удалось сохранить настройку')).toBeInTheDocument();
    expect(document.documentElement).not.toHaveClass('dark');
    await pressPalette();
    expect(await themeCommand('Светлая тема')).toHaveAttribute('aria-checked', 'true');
  });

  it('gives the focus back to where it was', async () => {
    openAt('/o/acme/projects');
    server.use(...profileWith('light'));
    await trigger();
    const link = await screen.findByRole('link', { name: 'Главная' });
    link.focus();
    await userEvent.keyboard('{Control>}k{/Control}');

    await userEvent.click(await themeCommand('Тёмная тема'));

    await waitFor(() => expect(link).toHaveFocus());
  });
});

const headings = async () =>
  Array.from((await palette()).querySelectorAll('[cmdk-group-heading]'), (el) => el.textContent);

describe('the list of the command palette', () => {
  const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta' });

  it('has the groups of a project page in order, with «Новая задача» chosen', async () => {
    openAt('/o/acme/p/TKT/board');
    server.use(organizationsAre([acme, beta]));
    await pressPalette();
    await themeCommand('Новая задача');

    expect(await headings()).toEqual([
      'Действия',
      'Текущий проект',
      'Разделы',
      'Проекты',
      'Организации',
      'Тема',
    ]);
    expect(names(await group('Тема'))).toEqual(['Светлая тема', 'Тёмная тема', 'Системная тема']);
    expect(await selected()).toHaveTextContent('Новая задача');
  });

  it('has no empty groups on the home page without projects', async () => {
    openAt('/o/acme', []);
    await pressPalette();
    await themeCommand('Светлая тема');
    await waitFor(async () =>
      expect((await palette()).querySelector('[aria-busy="true"]')).not.toBeInTheDocument(),
    );

    expect(await headings()).toEqual(['Действия', 'Разделы', 'Тема']);
  });

  it('finds «Тёмная тема» by « ТЕМНАЯ »', async () => {
    openAt('/o/acme');
    await pressPalette();
    await themeCommand('Светлая тема');

    await userEvent.type(await field(), ' ТЕМНАЯ ');

    const list = within(await palette());
    expect(list.getByRole('option', { name: 'Тёмная тема' })).toBeInTheDocument();
    expect(list.queryByRole('option', { name: 'Светлая тема' })).not.toBeInTheDocument();
  });
});

const WEB_1 = makeSearchResult({
  key: 'WEB-1',
  title: 'Страница входа',
  project: { key: 'WEB', name: 'Сайт' },
});
const TKT_2 = makeSearchResult({ key: 'TKT-2', title: 'Доска тормозит' });

const issueRow = async (key: string) =>
  within(await palette()).findByRole('option', { name: new RegExp(key) });

describe('issue search in the command palette', () => {
  it('opens the found issue on Enter with its card', async () => {
    const { router } = openAt('/o/acme/p/TKT/board', [tkt, web]);
    server.use(
      issueSearchIs([WEB_1]),
      http.get('*/api/organizations/:orgId/projects/:key', ({ params }) =>
        HttpResponse.json({
          ...(params.key === 'WEB' ? web : tkt),
          myRole: 'lead',
          access: LEAD_ACCESS,
        }),
      ),
      issueDetailIs(makeIssueDetail({ key: 'WEB-1', title: 'Страница входа' })),
    );
    await pressPalette();

    await userEvent.type(await field(), 'web-1');
    expect(await issueRow('WEB-1')).toHaveTextContent('WEB-1 Страница входа · Сайт');
    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/WEB/issues/WEB-1'));
    expect(paletteDialog()).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: /WEB-1/ })).toBeInTheDocument();
  });

  it('keeps the command first and chosen, with the issue below it', async () => {
    openAt('/o/acme/p/TKT/board');
    server.use(issueSearchIs([TKT_2]));
    await pressPalette();

    await userEvent.type(await field(), 'доска');
    await issueRow('TKT-2');

    expect(await headings()).toEqual(['Текущий проект', 'Задачи']);
    expect(await selected()).toHaveTextContent('Доска');
    expect(await selected()).not.toHaveTextContent('TKT-2');
  });

  it('keeps the choice the user moved with the arrows when the answer comes', async () => {
    openAt('/o/acme/p/TKT/board');
    let answer: (() => void) | undefined;
    server.use(
      http.get('*/api/organizations/:orgId/issues/search', async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json([makeSearchResult({ key: 'TKT-3', title: 'Проектная' })]);
      }),
    );
    await pressPalette();
    await userEvent.type(await field(), 'проект');
    await userEvent.keyboard('{ArrowDown}');
    const chosen = (await selected()).textContent;
    await waitFor(() => expect(answer).toBeDefined());

    answer!();
    await issueRow('TKT-3');

    expect((await selected()).textContent).toBe(chosen);
  });

  it('opens no old issue with Enter or a click before the answer to the new text', async () => {
    const { router } = openAt('/o/acme/p/TKT/board');
    server.use(
      http.get('*/api/organizations/:orgId/issues/search', async ({ request }) => {
        if (new URL(request.url).searchParams.get('q') !== 'вход') await delay('infinite');
        return HttpResponse.json([WEB_1]);
      }),
    );
    await pressPalette();
    await userEvent.type(await field(), 'вход');
    await issueRow('WEB-1');

    await userEvent.clear(await field());
    await userEvent.type(await field(), 'выход{Enter}');
    await userEvent.click(await issueRow('WEB-1'));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
    expect(paletteDialog()).toBeInTheDocument();
  });
});

describe('messages of the search in the command palette', () => {
  const nothing = async () => within(await palette()).queryByText('Ничего не найдено');

  it('says that nothing is found, but not before the answer', async () => {
    openAt('/o/acme/p/TKT/board');
    let answer: (() => void) | undefined;
    server.use(
      http.get('*/api/organizations/:orgId/issues/search', async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json([]);
      }),
    );
    await pressPalette();
    await userEvent.type(await field(), 'zzz');
    await waitFor(() => expect(answer).toBeDefined());
    expect(await nothing()).not.toBeInTheDocument();
    expect((await palette()).querySelector('[aria-busy="true"]')).toBeInTheDocument();

    answer!();

    await waitFor(async () => expect(await nothing()).toBeInTheDocument());
    expect((await palette()).querySelector('[aria-busy="true"]')).not.toBeInTheDocument();
    // The next letter makes the answer old, so the message leaves at once.
    await userEvent.type(await field(), 'z');
    expect(await nothing()).not.toBeInTheDocument();
  });

  it('tells that the search failed and keeps the matching command', async () => {
    openAt('/o/acme/p/TKT/board');
    server.use(issueSearchFails(500));
    await pressPalette();

    await userEvent.type(await field(), 'отч');

    expect(await within(await palette()).findByRole('alert')).toHaveTextContent(
      'Не удалось выполнить поиск',
    );
    expect(within(await palette()).getByRole('option', { name: 'Отчёты' })).toBeInTheDocument();
    expect(await nothing()).not.toBeInTheDocument();
  });
});

const mainArea = () => screen.getByRole('main');
const inside = (element: HTMLElement) =>
  waitFor(() => expect(element).toContainElement(document.activeElement as HTMLElement));
/** Lets the closing of the palette finish, so it cannot move the focus later. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

describe('the focus after a move from the command palette', () => {
  const card = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа' });
  const found = makeSearchResult({ key: 'TKT-1', title: 'Форма входа' });

  it('goes to the main area of another page', async () => {
    const { router } = openAt('/o/acme/p/TKT/board');
    await pressPalette();

    await userEvent.click(within(await palette()).getByRole('option', { name: 'Бэклог' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
    await waitFor(() => expect(mainArea()).toHaveFocus());
  });

  it('goes to the main area when the chosen page is already open', async () => {
    openAt('/o/acme/p/TKT/board');
    await screen.findByRole('heading', { name: 'Спринт 1' });
    await pressPalette();

    await userEvent.click(within(await palette()).getByRole('option', { name: 'Доска' }));

    await waitFor(() => expect(mainArea()).toHaveFocus());
  });

  const sprintTitle = () => screen.findByRole('heading', { name: 'Спринт 1' });

  it('is not taken by the main area on a click on plain text', async () => {
    openAt('/o/acme/p/TKT/board');

    await userEvent.click(await sprintTitle());

    expect(document.body).toHaveFocus();
  });

  it('leaves the main area on a click on plain text after a move', async () => {
    openAt('/o/acme/p/TKT/board');
    await sprintTitle();
    await pressPalette();
    await userEvent.click(within(await palette()).getByRole('option', { name: 'Доска' }));
    await waitFor(() => expect(mainArea()).toHaveFocus());

    await userEvent.click(await sprintTitle());

    expect(document.body).toHaveFocus();
    expect(mainArea()).not.toHaveAttribute('tabindex');
  });

  it('returns to the main area when the palette opened from it closes', async () => {
    openAt('/o/acme/p/TKT/board');
    await sprintTitle();
    await pressPalette();
    await userEvent.click(within(await palette()).getByRole('option', { name: 'Доска' }));
    await waitFor(() => expect(mainArea()).toHaveFocus());

    await userEvent.keyboard('{Control>}k{/Control}');
    await field();
    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(mainArea()).toHaveFocus());
  });

  it('stays in the card of the chosen issue', async () => {
    openAt('/o/acme/p/TKT/board');
    server.use(issueSearchIs([found]), issueDetailIs(card));
    await pressPalette();
    await userEvent.type(await field(), 'tkt-1');
    await issueRow('TKT-1');

    await userEvent.keyboard('{Enter}');

    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await inside(panel);
    await settle();
    expect(panel).toContainElement(document.activeElement as HTMLElement);
  });

  it('goes into the card when the chosen issue is already open', async () => {
    server.use(issueSearchIs([found]), issueDetailIs(card));
    openAt('/o/acme/p/TKT/issues/TKT-1');
    server.use(issueDetailIs(card));
    const panel = await screen.findByRole('dialog', { name: /TKT-1/ });
    await within(panel).findByRole('heading', { level: 2, name: 'Форма входа' });
    await pressPalette();
    server.use(issueSearchIs([found]));
    await userEvent.type(await field(), 'tkt-1');
    await issueRow('TKT-1');

    await userEvent.keyboard('{Enter}');

    await settle();
    expect(panel).toContainElement(document.activeElement as HTMLElement);
  });
});

/** The field must name the chosen row for a screen reader. */
const expectNamedRow = () =>
  waitFor(async () => {
    const row = await selected();
    expect(row.id).not.toBe('');
    expect(await field()).toHaveAttribute('aria-activedescendant', row.id);
    expect(within(await palette()).getByRole('listbox')).toHaveAttribute(
      'aria-activedescendant',
      row.id,
    );
  });

describe('the chosen row of the command palette for a screen reader', () => {
  it('is named right after opening', async () => {
    openAt('/o/acme/p/TKT/board');
    await pressPalette();
    await newIssueCommand();

    expect(await selected()).toHaveTextContent('Новая задача');
    await expectNamedRow();
  });

  it('is named after the arrows and then a text', async () => {
    openAt('/o/acme/p/TKT/board');
    server.use(issueSearchIs([]));
    await pressPalette();
    await newIssueCommand();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}');
    await expectNamedRow();

    await userEvent.type(await field(), 'н');

    expect(await selected()).toHaveTextContent('Новая задача');
    await expectNamedRow();
  });

  it('is named when the projects and the issues arrive later', async () => {
    openAt('/o/acme');
    let answer: (() => void) | undefined;
    server.use(
      http.get('*/api/organizations/:orgId/projects', async () => {
        await delay(50);
        return HttpResponse.json([tkt]);
      }),
      http.get('*/api/organizations/:orgId/issues/search', async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json([TKT_2]);
      }),
    );
    await pressPalette();
    await userEvent.type(await field(), 'tkt');
    await waitFor(() => expect(answer).toBeDefined());
    await within(await palette()).findByRole('option', { name: /Takt/ });
    await expectNamedRow();

    answer!();
    await issueRow('TKT-2');

    await expectNamedRow();
  });
});

describe('the scroll of the command palette', () => {
  it('returns to the top when the text changes', async () => {
    openAt('/o/acme');
    await pressPalette();
    await themeCommand('Светлая тема');
    const list = within(await palette()).getByRole('listbox');
    list.scrollTop = 120;

    await userEvent.type(await field(), 'т');

    expect(list.scrollTop).toBe(0);
  });
});

/**
 * jsdom has no animations, so the content of a dialog leaves at once. With its own animation name
 * for each state Radix keeps the closed content, like a browser does for 100 ms.
 */
function animateDialogs() {
  const real = window.getComputedStyle.bind(window);
  vi.stubGlobal('CSS', { escape: (value: string) => value });
  return vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    const styles = real(element, pseudo);
    if (element.getAttribute('data-slot') !== 'dialog-content') return styles;
    return new Proxy(styles, {
      get(target, property) {
        if (property === 'animationName') {
          return element.getAttribute('data-state') === 'closed' ? 'exit' : 'enter';
        }
        const value = Reflect.get(target, property) as unknown;
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  });
}

const closingContent = () =>
  document.querySelector<HTMLElement>('[data-slot="dialog-content"][data-state="closed"]');

async function finishClosing() {
  const content = closingContent()!;
  const end = Object.assign(new Event('animationend'), { animationName: 'exit' });
  act(() => void content.dispatchEvent(end));
  await settle();
  expect(content).not.toBeInTheDocument();
}

const ctrlK = () => userEvent.keyboard('{Control>}k{/Control}');

describe('the command palette while it closes', () => {
  let animation: ReturnType<typeof animateDialogs>;
  beforeEach(() => {
    animation = animateDialogs();
  });
  afterEach(() => {
    animation.mockRestore();
    vi.unstubAllGlobals();
  });

  it.each(['Enter', 'click'])('does not run a command again on a second %s', async (second) => {
    const { router } = openAt('/o/acme/p/TKT/board');
    await screen.findByRole('heading', { name: 'Спринт 1' });
    await pressPalette();
    const row = within(await palette()).getByRole('option', { name: 'Отчёты' });
    const visits: string[] = [];
    const unsubscribe = router.subscribe((state) => {
      if (state.navigation.state === 'idle') visits.push(state.location.key);
    });
    await userEvent.type(await field(), 'отч{Enter}');
    expect(closingContent()).toContainElement(document.activeElement as HTMLElement);
    await settle();
    const moves = new Set(visits).size;

    if (second === 'Enter') await userEvent.keyboard('{Enter}');
    else fireEvent.click(row.isConnected ? row : within(closingContent()!).getByRole('option'));
    await settle();

    expect(new Set(visits).size).toBe(moves);
    unsubscribe();
  });

  it('opens again on Ctrl+K with an empty field and the first row chosen', async () => {
    openAt('/o/acme/p/TKT/backlog');
    const tab = await screen.findByRole('link', { name: 'Доска' });
    await trigger();
    tab.focus();
    await ctrlK();
    await newIssueCommand();
    await userEvent.type(await field(), 'тема');
    await userEvent.keyboard('{ArrowDown}');
    await ctrlK();
    expect(closingContent()).toContainElement(document.activeElement as HTMLElement);

    await ctrlK();

    expect(closingContent()).not.toBeInTheDocument();
    expect(await field()).toHaveValue('');
    expect(await field()).toHaveFocus();
    await waitFor(async () => expect(await selected()).toHaveTextContent('Новая задача'));

    // The element from before the first opening is still the one to return to.
    await userEvent.keyboard('{Escape}');
    await finishClosing();
    expect(tab).toHaveFocus();
  });

  it('saves a chosen theme once when it opens again', async () => {
    openAt('/o/acme/projects');
    let saved = 0;
    server.use(
      http.patch('*/api/me', () => {
        saved += 1;
        return HttpResponse.json(makeUser({ name: 'Анна', theme: 'dark' }));
      }),
      ...profileWith('light'),
    );
    await pressPalette();
    await userEvent.click(await themeCommand('Тёмная тема'));

    await ctrlK();

    await waitFor(() => expect(saved).toBe(1));
    expect(await field()).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await finishClosing();
    expect(saved).toBe(1);
  });

  it('drops a chosen «Новая задача» when it opens again', async () => {
    const { router } = openAt('/o/acme/p/TKT/board');
    await pressPalette();
    await newIssueCommand();
    await userEvent.keyboard('{Enter}');

    await ctrlK();
    expect(await field()).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await finishClosing();

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/board');
    expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
  });

  it('keeps the main area to return to after a move', async () => {
    const { router } = openAt('/o/acme/p/TKT/board');
    const tab = await screen.findByRole('link', { name: 'Доска' });
    await trigger();
    tab.focus();
    await ctrlK();
    await userEvent.type(await field(), 'отч{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/reports'));

    await ctrlK();
    expect(closingContent()).not.toBeInTheDocument();
    expect(await field()).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    await finishClosing();

    expect(mainArea()).toHaveFocus();
  });
});
