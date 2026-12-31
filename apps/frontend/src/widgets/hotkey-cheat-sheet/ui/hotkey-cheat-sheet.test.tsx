import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { backlogIs, labelsAre, myIssuesAre } from '@/test/issues';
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
import { activeSprintsAre } from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function openAt(route: string) {
  server.use(
    meAs(makeUser({ name: 'Анна' })),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, LEAD_ACCESS),
    projectVisitsAccepted(),
    projectMembersAre([]),
    projectKeysAre({}),
    labelsAre([]),
    backlogIs([]),
    myIssuesAre([]),
    activeSprintsAre([]),
    http.get('*/api/organizations/:orgId/members', () => HttpResponse.json([])),
  );
  return renderWithProviders(route);
}

const sheet = () => screen.findByRole('dialog', { name: 'Горячие клавиши' });

/** The header has the search button once the organization is known, so a press is not lost. */
const loaded = () => screen.findByRole('button', { name: 'Поиск задач' });

const rows = (dialog: HTMLElement, group: string) =>
  within(within(dialog).getByRole('list', { name: group }))
    .getAllByRole('listitem')
    .map((row) => row.textContent);

describe('HotkeyCheatSheet', () => {
  // The platform of the combination is mocked in some tests.
  afterEach(() => vi.restoreAllMocks());

  it('opens on «?» and names every key and its action by place', async () => {
    openAt('/o/acme');
    await loaded();
    await userEvent.keyboard('?');

    const dialog = await sheet();
    expect(rows(dialog, 'Любая страница организации')).toEqual([
      'Командная палитраCtrlK',
      'Новая задачаN',
      'Поиск задач/',
      'Переключатель организацийO',
      'Бэклог проектаGзатемB',
      'Доска проектаGзатемD',
      'Активный спринтGзатемS',
      'Отчёты проектаGзатемR',
      'Горячие клавиши?',
    ]);
    expect(rows(dialog, 'Карточка задачи')).toEqual([
      'Скопировать ключ задачиC',
      'ИсполнительA',
      'СтатусS',
      'ПриоритетP',
      'ОценкаE',
      'МеткиL',
    ]);
    expect(rows(dialog, 'Бэклог')).toEqual([
      'Переместить задачу вышеAlt↑',
      'Переместить задачу нижеAlt↓',
    ]);
    expect(rows(dialog, 'Доска')).toEqual([
      'Переместить карточку вправоShift→',
      'Переместить карточку влевоShift←',
    ]);
  });

  it('opens from the user menu on the profile page and gives the focus back to it', async () => {
    openAt('/me/profile');
    const trigger = await screen.findByRole('button', { name: 'Анна' });
    await userEvent.click(trigger);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Горячие клавиши' }));

    expect(await sheet()).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('gives the focus back to the element it had before «?»', async () => {
    openAt('/o/acme/p/TKT/backlog');
    const tab = await screen.findByRole('link', { name: 'Доска' });
    await loaded();
    tab.focus();
    await userEvent.keyboard('?');
    await sheet();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(tab).toHaveFocus());
  });

  it('has no «?» on the profile page', async () => {
    openAt('/me/profile');
    await screen.findByRole('button', { name: 'Анна' });
    await userEvent.keyboard('?');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('has no «?» in the wizard of a new organization', async () => {
    openAt('/onboarding/new/acme/colleagues');
    await screen.findByRole('heading', { level: 1 });
    await userEvent.keyboard('?');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('stays closed while another dialog is open', async () => {
    const { router } = openAt('/o/acme/projects');
    await userEvent.click(await screen.findByRole('button', { name: 'Создать проект' }));
    const dialog = await screen.findByRole('dialog', { name: 'Новый проект' });
    within(dialog).getByRole('button', { name: 'Close' }).focus();
    await userEvent.keyboard('n/?');

    expect(screen.getAllByRole('dialog')).toEqual([dialog]);
    expect(router.state.location.pathname).toBe('/o/acme/projects');
  });

  const checkbox = async () =>
    within(await sheet()).getByRole('checkbox', { name: 'Включить горячие клавиши' });

  async function openFromMenu() {
    await userEvent.click(await screen.findByRole('button', { name: 'Анна' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Горячие клавиши' }));
  }

  it.each([
    ['Linux x86_64', 'Ctrl K'],
    ['MacIntel', '⌘ K'],
  ])('says on %s that «%s» works with the keys off', async (platform, keys) => {
    vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
    openAt('/o/acme');
    await loaded();
    await userEvent.keyboard('?');

    const note = `Командная палитра (${keys}) работает всегда`;
    expect(await checkbox()).toHaveAccessibleDescription(note);
    expect(within(await sheet()).getByText(note)).toBeVisible();
  });

  it('keeps the command palette with the keys off', async () => {
    openAt('/o/acme');
    await loaded();
    await userEvent.keyboard('?');
    await userEvent.click(await checkbox());
    await userEvent.keyboard('{Escape}');

    await userEvent.keyboard('{Control>}k{/Control}');

    expect(await screen.findByRole('dialog', { name: 'Командная палитра' })).toBeInTheDocument();
  });

  it('turns the keys off with the checkbox', async () => {
    const { router } = openAt('/o/acme/p/TKT/backlog');
    await screen.findByRole('button', { name: 'Создать задачу' });
    await userEvent.keyboard('?');
    expect(await checkbox()).toBeChecked();
    await userEvent.click(await checkbox());
    await userEvent.keyboard('{Escape}');

    await userEvent.keyboard('n?gd');

    expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog');
  });

  it('keeps the keys off after a reload until the checkbox is set again', async () => {
    const first = openAt('/o/acme/p/TKT/backlog');
    await openFromMenu();
    await userEvent.click(await checkbox());
    first.unmount();

    openAt('/o/acme/p/TKT/backlog');
    await loaded();
    await userEvent.keyboard('?');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await openFromMenu();
    expect(await checkbox()).not.toBeChecked();
    await userEvent.click(await checkbox());
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('?');
    expect(await sheet()).toBeInTheDocument();
  });
});
