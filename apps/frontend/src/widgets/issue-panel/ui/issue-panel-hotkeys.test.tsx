import { commentsAre } from '@/test/comments';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectAccess } from '@takt/contracts';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogIs,
  issueDetailIs,
  issueSearchIs,
  issueUpdates,
  boardSprintIs,
  labelsAre,
  makeIssue,
  makeIssueDetail,
  makeSearchResult,
  makeSprint,
  type UpdateIssueRequest,
} from '@/test/issues';
import {
  LEAD_ACCESS,
  makeProject,
  makeProjectMember,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';
import { activeSprintsAre, makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import type { IssueCard } from '@/entities/issue';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const PATH = '/o/acme/p/TKT/issues/TKT-1';
const activeSprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });

async function openCard(
  card: IssueCard = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }),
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
    backlogIs([makeIssue({ key: card.key })]),
    issueDetailIs(card),
    commentsAre([]),
    projectMembersAre([makeProjectMember({ name: 'Вера' })]),
    labelsAre([]),
  );
  const { router } = renderWithProviders(`/o/acme/p/TKT/issues/${card.key}`);
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return { panel, router };
}

const value = (panel: HTMLElement, name: string) =>
  within(panel).getByText(name, { selector: 'dt' }).nextElementSibling as HTMLElement;

const trigger = (panel: HTMLElement, name: string) =>
  within(value(panel, name)).getByRole('combobox');

describe('IssuePanel property keys', () => {
  it('opens the list of statuses on «S» and lets the keyboard pick one', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      issueUpdates(card, (request) => {
        requests.push(request);
        Object.assign(card, request);
      }),
    );
    const { panel, router } = await openCard(card);

    await userEvent.keyboard('s');

    expect(await screen.findByRole('option', { name: /To Do/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATH);

    await userEvent.keyboard('{ArrowDown}{Enter}');

    await waitFor(() => expect(requests).toEqual([{ status: 'todo' }]));
    expect(trigger(panel, 'Статус')).toHaveFocus();
  });

  // The list of labels of a new project has no items, only its search field.
  it.each([
    ['s', 'Статус', 'option', 'To Do'],
    ['p', 'Приоритет', 'option', 'Высокий'],
    ['e', 'Оценка', 'option', '13'],
    ['l', 'Метки', 'combobox', 'Найти метку'],
  ])(
    'opens the list on «%s», then gives the focus to «%s» on Esc',
    async (key, name, role, item) => {
      const { panel, router } = await openCard();

      await userEvent.keyboard(key);

      const found = await screen.findByRole(role, { name: item });
      // The list takes the focus.
      expect(found.closest('[data-slot="popover-content"]')).toContainElement(
        document.activeElement as HTMLElement,
      );
      expect(trigger(panel, name)).toHaveAttribute('aria-expanded', 'true');
      expect(trigger(panel, name)).toHaveAttribute('aria-keyshortcuts', key.toUpperCase());

      await userEvent.keyboard('{Escape}');

      expect(trigger(panel, name)).toHaveAttribute('aria-expanded', 'false');
      expect(trigger(panel, name)).toHaveFocus();
      expect(panel).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(PATH);
    },
  );

  it('picks the assignee from the keyboard without typing «a» into the search', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    server.use(
      issueUpdates(card, ({ assigneeId }) => {
        card.assignee = { userId: assigneeId!, name: 'Вера', avatarUrl: null };
      }),
    );
    const { panel } = await openCard(card);

    await userEvent.keyboard('a');

    const search = await screen.findByRole('combobox', { name: 'Найти участника' });
    expect(search).toHaveFocus();
    await userEvent.keyboard('Вер');
    expect(search).toHaveValue('Вер');
    await userEvent.keyboard('{Enter}');

    await waitFor(() => expect(value(panel, 'Исполнитель')).toHaveTextContent('Вера'));
    expect(trigger(panel, 'Исполнитель')).toHaveFocus();
  });

  it('opens no list on «E» in the card of an epic, which shows no hint for it', async () => {
    const { panel } = await openCard(
      makeIssueDetail({ key: 'TKT-2', type: 'epic', title: 'Онбординг', storyPoints: null }),
    );

    await userEvent.keyboard('e');

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(within(panel).queryByText('E', { selector: 'kbd' })).not.toBeInTheDocument();
  });

  it('opens no list for an implicit Viewer', async () => {
    await openCard(undefined, { role: 'viewer', scrumRole: null, permissions: ['view'] });

    await userEvent.keyboard('asple');

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('opens a list while the focus is on the backlog next to the card', async () => {
    const { panel } = await openCard();
    const tab = screen.getByRole('link', { name: 'Доска' });
    tab.focus();

    await userEvent.keyboard('p');

    expect(await screen.findByRole('option', { name: 'Высокий' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(trigger(panel, 'Приоритет')).toHaveFocus();
  });

  it('types the letters into the editor of the description', async () => {
    const { panel } = await openCard();
    await userEvent.click(within(panel).getByRole('button', { name: 'Добавьте описание' }));
    const editor = within(panel).getByRole('textbox', { name: 'Описание' });

    await userEvent.type(editor, 'escape');

    expect(editor).toHaveTextContent('escape');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('opens the active sprint on «G» then «S» instead of the list of statuses', async () => {
    server.use(
      activeSprintsAre([]),
      boardSprintIs(activeSprint),
      sprintOverviewIs(makeSprintOverview()),
    );
    const { router } = await openCard();

    await userEvent.keyboard('gs');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1'));
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('has no property keys and no hints with the hotkeys off', async () => {
    localStorage.setItem('takt-hotkeys', 'off');
    const { panel } = await openCard();

    await userEvent.keyboard('s');

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(panel.querySelector('kbd')).not.toBeInTheDocument();
    expect(panel.querySelector('[aria-keyshortcuts]')).not.toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Скопировать ключ' })).toBeInTheDocument();
  });
});

describe('Esc in the header search over the card', () => {
  const search = () => screen.getByRole('combobox', { name: 'Поиск задач' });

  let reset: () => void;
  beforeEach(() => {
    reset = setViewportWidth(1280);
  });
  afterEach(() => reset());

  it.each([1280, 390])('returns the focus to the card at %i px', async (width) => {
    reset();
    reset = setViewportWidth(width);
    const { panel, router } = await openCard();
    await userEvent.keyboard('/');
    expect(search()).toHaveFocus();

    await userEvent.keyboard('{Escape}');

    expect(panel).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATH);
    expect(panel).toContainElement(document.activeElement as HTMLElement);

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
  });

  it('hides the list of results first, then leaves the field, then closes the card', async () => {
    server.use(issueSearchIs([makeSearchResult({ key: 'TKT-7', title: 'Падает вход' })]));
    const { panel, router } = await openCard();
    await userEvent.keyboard('/');
    await userEvent.keyboard('вход');
    await screen.findByRole('option', { name: /TKT-7/ });

    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('option', { name: /TKT-7/ })).not.toBeInTheDocument();
    expect(search()).toHaveFocus();
    expect(search()).toHaveValue('вход');

    await userEvent.keyboard('{Escape}');

    expect(router.state.location.pathname).toBe(PATH);
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    expect(search()).toHaveValue('вход');

    await userEvent.keyboard('{Escape}');

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
  });

  it('keeps the unsaved text of an editor in the card', async () => {
    const { panel, router } = await openCard();
    await userEvent.click(within(panel).getByRole('button', { name: 'Добавьте описание' }));
    const editor = within(panel).getByRole('textbox', { name: 'Описание' });
    await userEvent.type(editor, 'черновик');
    search().focus();

    await userEvent.keyboard('{Escape}');

    expect(router.state.location.pathname).toBe(PATH);
    expect(editor).toHaveTextContent('черновик');
  });
});

/** The letters that the card shows, each with the place it stands at. */
const hints = (panel: HTMLElement) =>
  Array.from(panel.querySelectorAll('kbd')).map((hint) => {
    expect(hint).toHaveAttribute('aria-hidden', 'true');
    const place = hint.closest('button, dt') as HTMLElement;
    const name = place.getAttribute('aria-label') ?? place.textContent!.slice(0, -1);
    return `${name} ${hint.textContent}`;
  });

describe('Esc in another dialog over the card', () => {
  // Radix takes `Esc` away from the card only one render after a new dialog joins the layers. A
  // dialog outside of Radix keeps the card in that state.
  it('does not close the card', async () => {
    const { panel, router } = await openCard();
    const other = document.createElement('div');
    other.setAttribute('role', 'dialog');
    const field = document.createElement('input');
    other.append(field);
    document.body.append(other);
    field.focus();

    await userEvent.keyboard('{Escape}');

    expect(panel).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATH);
    other.remove();
  });
});

describe('a fast Esc in the delete confirmation', () => {
  it('does not close the card', async () => {
    const { panel, router } = await openCard();
    // Radix takes `Esc` away from the card only one render after the confirmation opens.
    const confirmation = document.createElement('div');
    confirmation.setAttribute('role', 'alertdialog');
    const cancel = document.createElement('button');
    confirmation.append(cancel);
    document.body.append(confirmation);
    cancel.focus();

    await userEvent.keyboard('{Escape}');

    expect(panel).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(PATH);
    confirmation.remove();
  });
});

describe('IssuePanel key hints', () => {
  it('shows a Lead the letter of the copy button and of five properties', async () => {
    const { panel } = await openCard();

    expect(hints(panel)).toEqual([
      'Скопировать ключ C',
      'Статус S',
      'Приоритет P',
      'Оценка E',
      'Исполнитель A',
      'Метки L',
    ]);
  });

  it('shows an implicit Viewer only the letter of the copy button', async () => {
    const { panel } = await openCard(undefined, {
      role: 'viewer',
      scrumRole: null,
      permissions: ['view'],
    });

    expect(hints(panel)).toEqual(['Скопировать ключ C']);
  });
});
