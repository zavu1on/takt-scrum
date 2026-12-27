import type { IncomingInvitationsResponse, Notification } from '@takt/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import { createQueryClient } from '@/app/query-client';
import { historyIs, makeHistoryEntry } from '@/test/history';
import { incomingInvitationsAre, makeIncomingInvitation } from '@/test/invitations';
import { checkInDigestIs, myCheckInIs } from '@/test/check-ins';
import { commentsAre, makeComment, textDoc } from '@/test/comments';
import {
  makeArrhythmiaNotification,
  makeNotification,
  notificationServer,
  notificationsAre,
} from '@/test/notifications';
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
import { sprintPulseIs } from '@/test/pulse';
import { activeSprintsAre, makeSprintOverview, sprintOverviewIs } from '@/test/sprints';
import { backlogIs, issueDetailIs, labelsAre, makeIssueDetail, myIssuesAre } from '@/test/issues';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { setViewportWidth } from '@/test/viewport';

interface Setup {
  notifications?: Notification[];
  unreadCount?: number;
  invitations?: IncomingInvitationsResponse;
}

/** Vera opens the home of «Acme». */
function signedIn({ notifications = [], unreadCount, invitations = [] }: Setup = {}) {
  const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
  server.use(
    meAs(makeUser({ name: 'Вера', emailVerified: true })),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([]),
    http.get('*/api/organizations/:orgId/members', () => HttpResponse.json([])),
    myIssuesAre([]),
    activeSprintsAre([]),
    notificationsAre(notifications, unreadCount),
    incomingInvitationsAre(invitations),
  );
  return acme;
}

const open = () => renderWithProviders('/o/acme');

const bell = () => screen.findByRole('button', { name: /^Уведомления/ });

/** Opens the center and returns it. */
async function openCenter(user = userEvent.setup()) {
  await user.click(await bell());
  return screen.findByRole('dialog', { name: 'Уведомления' });
}

const rowsOf = (center: HTMLElement) =>
  within(within(center).getByRole('list', { name: 'Список уведомлений' })).getAllByRole('listitem');

const invitationToBeta = () =>
  makeIncomingInvitation({ organization: { name: 'Beta', slug: 'beta' }, invitedByName: 'Глеб' });

describe('NotificationCenter bell', () => {
  it('counts unread notifications and incoming invitations in the badge and the name', async () => {
    signedIn({
      notifications: [makeNotification(), makeNotification()],
      invitations: [invitationToBeta()],
    });
    open();

    const button = await screen.findByRole('button', { name: 'Уведомления: 3' });
    expect(within(button).getByText('3')).toBeInTheDocument();
  });

  it('has no badge when there is nothing to show', async () => {
    signedIn({ notifications: [makeNotification({ readAt: '2027-01-11T09:05:00.000Z' })] });
    const { queryClient } = open();

    const button = await bell();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(button).toHaveAccessibleName('Уведомления');
    expect(button).toHaveTextContent('');
  });

  it('shows 99+ for more than ninety nine', async () => {
    signedIn({ notifications: [makeNotification()], unreadCount: 120 });
    open();

    const button = await screen.findByRole('button', { name: 'Уведомления: 99+' });
    expect(within(button).getByText('99+')).toBeInTheDocument();
  });

  it.each(['/me/profile', '/onboarding'])('is not in the header of %s', async (route) => {
    signedIn();
    const { queryClient } = renderWithProviders(route);

    await screen.findByRole('button', { name: /Вера/ });
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(screen.queryByRole('button', { name: /^Уведомления/ })).not.toBeInTheDocument();
  });
});

describe('NotificationCenter freshness', () => {
  afterEach(() => vi.useRealTimers());

  it('shows a new notification after a minute without a reload', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedIn();
    const { queryClient } = open();
    const button = await bell();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(button).toHaveAccessibleName('Уведомления');

    server.use(notificationsAre([makeNotification()]));
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await waitFor(() => expect(button).toHaveAccessibleName('Уведомления: 1'));
  });
});

describe('NotificationCenter list', () => {
  it('shows who did what, the issue and the time for each event', async () => {
    signedIn({
      notifications: [
        makeNotification({ type: 'issue_status_changed', from: 'todo', to: 'review' }),
        makeNotification({ type: 'issue_commented' }),
        makeNotification({ type: 'comment_mention' }),
        makeNotification({ type: 'issue_assigned' }),
      ],
    });
    open();
    const center = await openCenter();

    await within(center).findByRole('list', { name: 'Список уведомлений' });
    const texts = [
      'Анна меняет статус: To Do → Review',
      'Анна комментирует вашу задачу',
      'Анна упоминает вас в комментарии',
      'Анна назначает вам задачу',
    ];
    const rows = rowsOf(center);
    expect(rows).toHaveLength(4);
    rows.forEach((row, index) => {
      expect(within(row).getByText(texts[index]!)).toBeInTheDocument();
      expect(within(row).getByText('TKT-1')).toBeInTheDocument();
      expect(within(row).getByText('Настроить CI')).toBeInTheDocument();
      const time = row.querySelector('time')!;
      expect(time).toHaveAttribute('dateTime', '2027-01-11T09:00:00.000Z');
      expect(time).toHaveTextContent('2027');
    });
  });
});

describe('NotificationCenter row of an arrhythmia', () => {
  it('shows the zone, the score, the sprint and the time without an author', async () => {
    signedIn({ notifications: [makeArrhythmiaNotification()] });
    open();
    const center = await openCenter();

    await within(center).findByRole('list', { name: 'Список уведомлений' });
    const [row] = rowsOf(center);
    expect(within(row!).getByText('Пульс спринта в зоне «Аритмия»: 35 из 100')).toBeInTheDocument();
    expect(within(row!).getByText('TKT')).toBeInTheDocument();
    expect(within(row!).getByText('Спринт 1')).toBeInTheDocument();
    const time = row!.querySelector('time')!;
    expect(time).toHaveAttribute('dateTime', '2027-01-11T09:00:00.000Z');
    expect(time).toHaveTextContent('2027');
    expect(within(row!).getByText('Не прочитано')).toBeInTheDocument();
    // The text names the zone, so the icon is hidden from screen readers.
    const icon = row!.querySelector('svg.lucide-heart-crack')!;
    expect(icon.closest('[aria-hidden="true"]')).toBeInTheDocument();
    expect(row).not.toHaveTextContent('Анна');
    expect(row).not.toHaveTextContent('Удалённый пользователь');
    expect(row!.querySelector('[data-slot="avatar"]')).not.toBeInTheDocument();
  });
});

describe('NotificationCenter row of an arrhythmia in English and after reading', () => {
  it('tells the zone and the score in English', async () => {
    signedIn({ notifications: [makeArrhythmiaNotification()] });
    server.use(meAs(makeUser({ name: 'Vera', emailVerified: true, locale: 'en' })));
    renderWithProviders('/o/acme', { locale: 'en' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^Notifications/ }));
    const center = await screen.findByRole('dialog', { name: 'Notifications' });

    expect(
      await within(center).findByText('Sprint Pulse is in the “Arrhythmia” zone: 35 of 100'),
    ).toBeInTheDocument();
  });

  it('has no unread mark when it is read', async () => {
    signedIn({
      notifications: [
        makeArrhythmiaNotification(),
        makeArrhythmiaNotification({ readAt: '2027-01-11T09:05:00.000Z' }),
      ],
    });
    open();
    const center = await openCenter();

    await within(center).findByRole('list', { name: 'Список уведомлений' });
    const [unread, read] = rowsOf(center);
    expect(within(unread!).getByText('Не прочитано')).toBeInTheDocument();
    expect(within(read!).queryByText('Не прочитано')).not.toBeInTheDocument();
    expect(
      within(read!).queryByRole('button', { name: 'Отметить прочитанным' }),
    ).not.toBeInTheDocument();
  });
});

describe('NotificationCenter rows', () => {
  it('marks only the unread notification', async () => {
    signedIn({
      notifications: [
        makeNotification(),
        makeNotification({ readAt: '2027-01-11T09:05:00.000Z', type: 'issue_commented' }),
      ],
    });
    open();
    const center = await openCenter();

    await within(center).findByRole('list', { name: 'Список уведомлений' });
    const [unread, read] = rowsOf(center);
    expect(within(unread!).getByText('Не прочитано')).toBeInTheDocument();
    expect(within(read!).queryByText('Не прочитано')).not.toBeInTheDocument();
  });

  it('names a deleted author', async () => {
    signedIn({ notifications: [makeNotification({ actor: null })] });
    open();
    const center = await openCenter();

    expect(
      await within(center).findByText('Удалённый пользователь назначает вам задачу'),
    ).toBeInTheDocument();
  });
});

const notificationsFail = () =>
  http.get('*/api/organizations/:orgId/notifications', () =>
    HttpResponse.json(
      { statusCode: 500, error: 'Internal Server Error', message: 'Boom' },
      { status: 500 },
    ),
  );

describe('NotificationCenter states', () => {
  it('says that there are no notifications yet', async () => {
    signedIn();
    open();
    const center = await openCenter();

    expect(await within(center).findByText('Уведомлений пока нет')).toBeInTheDocument();
    expect(within(center).queryByRole('list')).not.toBeInTheDocument();
  });

  it('shows a skeleton while the notifications load for the first time', async () => {
    signedIn();
    server.use(http.get('*/api/organizations/:orgId/notifications', () => new Promise(() => {})));
    open();
    const center = await openCenter();

    expect(center.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(within(center).queryByText('Уведомлений пока нет')).not.toBeInTheDocument();
  });

  it('shows the load error and loads the list on retry', async () => {
    signedIn();
    server.use(notificationsFail());
    open();
    const user = userEvent.setup();
    const center = await openCenter(user);

    expect(await within(center).findByText('Не удалось загрузить уведомления')).toBeInTheDocument();

    server.use(notificationsAre([makeNotification()]));
    await user.click(within(center).getByRole('button', { name: 'Повторить' }));

    expect(await within(center).findByText('Анна назначает вам задачу')).toBeInTheDocument();
    expect(within(center).queryByText('Не удалось загрузить уведомления')).not.toBeInTheDocument();
  });

  it('keeps the list when a background refetch fails', async () => {
    signedIn({ notifications: [makeNotification()] });
    const { queryClient } = open();
    const center = await openCenter();
    await within(center).findByText('Анна назначает вам задачу');

    server.use(notificationsFail());
    await act(() => queryClient.refetchQueries({ queryKey: ['notifications'] }));

    expect(within(center).getByText('Анна назначает вам задачу')).toBeInTheDocument();
    expect(within(center).queryByText('Не удалось загрузить уведомления')).not.toBeInTheDocument();
  });

  it('loads new notifications when it opens', async () => {
    signedIn();
    const { queryClient } = open();
    await bell();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    server.use(notificationsAre([makeNotification()]));
    const center = await openCenter();

    expect(await within(center).findByText('Анна назначает вам задачу')).toBeInTheDocument();
  });

  it('opens with Enter and gives the focus back to the bell on Escape', async () => {
    signedIn({ notifications: [makeNotification()] });
    open();
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: 'Уведомления: 1' });

    button.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Уведомления' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });
});

/** The handlers of the card of `TKT-1`. */
function issueCardExists() {
  const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
  server.use(
    projectDetailIs(makeProject({ key: 'TKT' })),
    projectVisitsAccepted(),
    backlogIs([card]),
    issueDetailIs(card),
    commentsAre([]),
    projectMembersAre([]),
    labelsAre([]),
  );
}

const bellName = (name: string) => screen.getByRole('button', { name, hidden: true });

describe('NotificationCenter opening an issue', () => {
  it.each(['click', 'Enter'])(
    'opens the card on %s, closes the center and marks the notification read',
    async (how) => {
      const notification = makeNotification();
      signedIn();
      const api = notificationServer([notification]);
      server.use(...api.handlers);
      issueCardExists();
      const release = api.hold(notification.id);
      const { router } = open();
      const user = userEvent.setup();
      const center = await openCenter(user);
      const link = await within(center).findByRole('link', { name: /Анна назначает вам задачу/ });
      expect(link).toHaveAttribute('href', '/o/acme/p/TKT/issues/TKT-1');

      if (how === 'click') await user.click(link);
      else {
        link.focus();
        await user.keyboard('{Enter}');
      }

      // The page does not wait for the answer to the mark.
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-1');
      expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument();
      await waitFor(() => expect(api.marked).toEqual([notification.id]));
      expect(bellName('Уведомления')).toBeInTheDocument();
      release();
    },
  );

  it('reports a failed mark after the row has gone', async () => {
    const notification = makeNotification();
    signedIn();
    const api = notificationServer([notification]);
    server.use(...api.handlers);
    issueCardExists();
    api.fail(notification.id);
    const release = api.hold(notification.id);
    open();
    const user = userEvent.setup();
    const center = await openCenter(user);
    await user.click(await within(center).findByRole('link', { name: /назначает/ }));
    expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument();

    release();

    expect(await screen.findByText('Не удалось отметить уведомление')).toBeInTheDocument();
    await waitFor(() => expect(bellName('Уведомления: 1')).toBeInTheDocument());
  });

  it('marks nothing when the center is only opened', async () => {
    signedIn();
    const api = notificationServer([makeNotification()]);
    server.use(...api.handlers);
    const { queryClient } = open();
    const user = userEvent.setup();
    const center = await openCenter(user);
    await within(center).findByText('Анна назначает вам задачу');

    await user.keyboard('{Escape}');

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(api.marked).toEqual([]);
    expect(screen.getByRole('button', { name: 'Уведомления: 1' })).toBeInTheDocument();
  });
});

const SPRINT_PATH = '/o/acme/p/TKT/sprints/1';

/** The handlers of the page of «Спринт 1» of `TKT`. */
function sprintPageExists(overview = makeSprintOverview(), score = 100) {
  server.use(
    projectDetailIs(makeProject({ key: 'TKT' })),
    projectVisitsAccepted(),
    projectMembersAre([]),
    sprintOverviewIs(overview),
    sprintPulseIs({ score, zone: score < 50 ? 'arrhythmia' : 'steady' }),
    myCheckInIs(),
    checkInDigestIs(),
  );
}

const pulseSection = () => screen.findByRole('region', { name: 'Пульс спринта' });

async function clickTheArrhythmia(user: ReturnType<typeof userEvent.setup>) {
  const center = await openCenter(user);
  await user.click(await within(center).findByRole('link', { name: /Аритмия/ }));
}

describe('NotificationCenter opening a sprint', () => {
  it.each(['click', 'Enter'])(
    'opens the sprint page on %s, closes the center and marks the notification read',
    async (how) => {
      const notification = makeArrhythmiaNotification();
      signedIn();
      const api = notificationServer([notification]);
      server.use(...api.handlers);
      sprintPageExists(makeSprintOverview(), 35);
      const release = api.hold(notification.id);
      const { router } = open();
      const user = userEvent.setup();
      const center = await openCenter(user);
      const link = await within(center).findByRole('link', { name: /Аритмия/ });
      expect(link).toHaveAttribute('href', SPRINT_PATH);

      if (how === 'click') await user.click(link);
      else {
        link.focus();
        await user.keyboard('{Enter}');
      }

      expect(router.state.location.pathname).toBe(SPRINT_PATH);
      expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument();
      await waitFor(() => expect(api.marked).toEqual([notification.id]));
      expect(bellName('Уведомления')).toBeInTheDocument();
      release();
      await waitFor(async () => expect(await pulseSection()).toHaveTextContent('35 из 100'));
    },
  );

  it('opens the page of a sprint that has been completed since', async () => {
    signedIn();
    server.use(...notificationServer([makeArrhythmiaNotification()]).handlers);
    const overview = makeSprintOverview({
      completedPoints: 5,
      progress: null,
      finalPulse: { score: 42, zone: 'arrhythmia' },
    });
    sprintPageExists({ ...overview, sprint: { ...overview.sprint, status: 'completed' } });
    const { router } = open();

    await clickTheArrhythmia(userEvent.setup());

    expect(router.state.location.pathname).toBe(SPRINT_PATH);
    expect(await screen.findByText('Пульс: 42 из 100 · Аритмия')).toBeInTheDocument();
  });

  it('reads the sprint and its Pulse again when the page is already open', async () => {
    signedIn();
    server.use(...notificationServer([makeArrhythmiaNotification()]).handlers);
    sprintPageExists();
    renderWithProviders(SPRINT_PATH, { queryClient: createQueryClient() });
    const user = userEvent.setup();
    const section = await pulseSection();
    await waitFor(() => expect(section).toHaveTextContent('100 из 100'));
    const changed = makeSprintOverview();
    sprintPageExists({ ...changed, sprint: { ...changed.sprint, goal: 'Новая цель' } }, 35);

    await clickTheArrhythmia(user);

    await waitFor(() => expect(section).toHaveTextContent('35 из 100'));
    expect(await screen.findByText('Новая цель')).toBeInTheDocument();
  });
});

const CARD_PATH = '/o/acme/p/TKT/issues/TKT-1';

/** The card, the comments and the history of `TKT-1` with one comment and one history entry. */
function issueCardBefore() {
  signedIn();
  server.use(...notificationServer([makeNotification({ type: 'issue_commented' })]).handlers);
  issueCardExists();
  server.use(
    commentsAre([makeComment({ body: textDoc('Старый комментарий') })]),
    historyIs([makeHistoryEntry()]),
  );
}

/** Another member closes the issue and comments on it. The answers wait for the returned function. */
function issueChangesMeanwhile() {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', status: 'done' });
  const comments = [
    makeComment({ body: textDoc('Старый комментарий') }),
    makeComment({ body: textDoc('Новый комментарий') }),
  ];
  const history = [makeHistoryEntry(), makeHistoryEntry()];
  const held = (path: string, body: object) =>
    http.get(`*/api/organizations/:orgId/projects/:key/issues/:issueRef${path}`, async () => {
      await gate;
      return HttpResponse.json(body);
    });
  server.use(held('', card), held('/comments', comments), held('/history', history));
  return () => release();
}

const panel = () => screen.findByRole('dialog', { name: /TKT-1/ });

const statusOf = (card: HTMLElement) =>
  within(card).getByText('Статус', { selector: 'dt' }).nextElementSibling;

const historyOf = (card: HTMLElement) =>
  within(within(card).getByRole('list', { name: 'История' })).getAllByRole('listitem');

async function clickTheNotification(user: ReturnType<typeof userEvent.setup>) {
  const center = await openCenter(user);
  await user.click(await within(center).findByRole('link', { name: /комментирует/ }));
}

describe('NotificationCenter opening a recently seen issue', () => {
  it('shows the cached card while it reads it again, then the new comment, status and history', async () => {
    issueCardBefore();
    const { router } = renderWithProviders(CARD_PATH, { queryClient: createQueryClient() });
    const user = userEvent.setup();
    let card = await panel();
    await within(card).findByText('Старый комментарий');
    await user.click(within(card).getByRole('tab', { name: 'История' }));
    await within(card).findByRole('list', { name: 'История' });
    await user.click(within(card).getByRole('button', { name: 'Закрыть' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
    const release = issueChangesMeanwhile();

    await clickTheNotification(user);

    card = await panel();
    expect(within(card).getByText('Старый комментарий')).toBeInTheDocument();
    expect(statusOf(card)).toHaveTextContent('Backlog');
    expect(card.querySelector('[aria-busy="true"]')).not.toBeInTheDocument();
    expect(card).toHaveAttribute('aria-busy', 'false');
    await user.click(within(card).getByRole('tab', { name: 'История' }));
    expect(historyOf(card)).toHaveLength(1);
    expect(card.querySelector('[aria-busy="true"]')).not.toBeInTheDocument();

    release();

    await waitFor(() => expect(historyOf(card)).toHaveLength(2));
    await waitFor(() => expect(statusOf(card)).toHaveTextContent('Done'));
    await user.click(within(card).getByRole('tab', { name: /Комментарии/ }));
    expect(await within(card).findByText('Новый комментарий')).toBeInTheDocument();
  });

  it('reads the card again when it is already open under the center', async () => {
    issueCardBefore();
    renderWithProviders(CARD_PATH, { queryClient: createQueryClient() });
    const user = userEvent.setup();
    const card = await panel();
    await within(card).findByText('Старый комментарий');
    const release = issueChangesMeanwhile();

    await clickTheNotification(user);

    expect(within(card).getByText('Старый комментарий')).toBeInTheDocument();
    release();
    expect(await within(card).findByText('Новый комментарий')).toBeInTheDocument();
    await waitFor(() => expect(statusOf(card)).toHaveTextContent('Done'));
  });
});

/** Two unread notifications, the newer one first. */
async function openTwoUnread() {
  const second = makeNotification({ type: 'issue_commented' });
  const first = makeNotification({ type: 'comment_mention' });
  signedIn();
  const api = notificationServer([first, second]);
  server.use(...api.handlers);
  const { queryClient } = open();
  const user = userEvent.setup();
  const center = await openCenter(user);
  await within(center).findByRole('list', { name: 'Список уведомлений' });
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  return { api, user, center, queryClient, first, second };
}

const markButtonOf = (row: HTMLElement) =>
  within(row).getByRole('button', { name: 'Отметить прочитанным' });

const unreadMarks = (center: HTMLElement) =>
  rowsOf(center).map((row) => within(row).queryByText('Не прочитано') !== null);

describe('NotificationCenter marking one as read', () => {
  it('marks without opening the issue and keeps the center open', async () => {
    const { api, user, center, first } = await openTwoUnread();
    const [row] = rowsOf(center);
    expect(markButtonOf(row!)).toHaveAccessibleDescription(/Анна упоминает вас.*Настроить CI/);

    await user.click(markButtonOf(row!));

    expect(screen.getByRole('dialog', { name: 'Уведомления' })).toBeInTheDocument();
    await waitFor(() => expect(unreadMarks(center)).toEqual([false, true]));
    expect(bellName('Уведомления: 1')).toBeInTheDocument();
    expect(api.marked).toEqual([first.id]);
    expect(
      within(rowsOf(center)[0]!).queryByRole('button', { name: 'Отметить прочитанным' }),
    ).not.toBeInTheDocument();
  });

  it('brings the mark and the badge back when the server refuses', async () => {
    const { api, user, center, first } = await openTwoUnread();
    api.fail(first.id);
    const release = api.hold(first.id);

    await user.click(markButtonOf(rowsOf(center)[0]!));
    await waitFor(() => expect(unreadMarks(center)).toEqual([false, true]));
    release();

    expect(await screen.findByText('Не удалось отметить уведомление')).toBeInTheDocument();
    await waitFor(() => expect(unreadMarks(center)).toEqual([true, true]));
    expect(bellName('Уведомления: 2')).toBeInTheDocument();
  });

  it('keeps a mark that is still being saved when another one is done', async () => {
    const { api, user, center, queryClient, first, second } = await openTwoUnread();
    const release = api.hold(second.id);

    await user.click(markButtonOf(rowsOf(center)[1]!));
    await user.click(markButtonOf(rowsOf(center)[0]!));
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    expect(api.marked).toEqual([second.id, first.id]);
    expect(unreadMarks(center)).toEqual([false, false]);
    release();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(unreadMarks(center)).toEqual([false, false]);
  });

  it('does not undo another saved mark when one fails', async () => {
    const { api, user, center, queryClient, second } = await openTwoUnread();
    api.fail(second.id);
    const release = api.hold(second.id);

    await user.click(markButtonOf(rowsOf(center)[1]!));
    await user.click(markButtonOf(rowsOf(center)[0]!));
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    // The server is gone, so only the rollback can change the list.
    server.use(notificationsFail());
    release();

    await waitFor(() => expect(unreadMarks(center)).toEqual([false, true]));
    expect(bellName('Уведомления: 1')).toBeInTheDocument();
  });
});

const readAllButton = (center: HTMLElement) =>
  within(center).queryByRole('button', { name: 'Прочитать все' });

/** Three unread notifications, the newest first, and an invitation to «Beta». */
async function openThreeUnreadAndInvitation() {
  const older = [makeNotification(), makeNotification()];
  const newest = makeNotification();
  signedIn({ invitations: [invitationToBeta()] });
  const api = notificationServer([newest, older[1]!, older[0]!]);
  server.use(...api.handlers);
  const { queryClient } = open();
  const user = userEvent.setup();
  const center = await openCenter(user);
  await within(center).findByRole('list', { name: 'Список уведомлений' });
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  return { api, user, center, queryClient, newest };
}

describe('NotificationCenter marking all as read', () => {
  it('marks everything up to the newest shown one and keeps the invitation in the badge', async () => {
    const { api, user, center, queryClient, newest } = await openThreeUnreadAndInvitation();
    expect(bellName('Уведомления: 4')).toBeInTheDocument();
    const release = api.hold('all');

    await user.click(readAllButton(center)!);

    // The list changes before the server answers.
    await waitFor(() => expect(unreadMarks(center)).toEqual([false, false, false]));
    expect(readAllButton(center)).not.toBeInTheDocument();
    expect(bellName('Уведомления: 1')).toBeInTheDocument();
    expect(invitationsIn(center)).toHaveTextContent('Глеб приглашает вас в Beta');
    release();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(api.through).toEqual([newest.id]);
    expect(unreadMarks(center)).toEqual([false, false, false]);
    expect(bellName('Уведомления: 1')).toBeInTheDocument();
  });

  it('brings the marks and the badge back when the server refuses', async () => {
    const { api, user, center } = await openThreeUnreadAndInvitation();
    api.fail('all');
    const release = api.hold('all');

    await user.click(readAllButton(center)!);
    await waitFor(() => expect(unreadMarks(center)).toEqual([false, false, false]));
    server.use(notificationsFail());
    release();

    expect(await screen.findByText('Не удалось отметить уведомления')).toBeInTheDocument();
    await waitFor(() => expect(unreadMarks(center)).toEqual([true, true, true]));
    expect(readAllButton(center)).toBeInTheDocument();
    expect(bellName('Уведомления: 4')).toBeInTheDocument();
  });

  it('counts the unread ones outside the list as read too', async () => {
    signedIn();
    server.use(
      notificationsAre([makeNotification()], 60),
      http.post('*/api/organizations/:orgId/notifications/read-all', () => new Promise(() => {})),
    );
    open();
    const user = userEvent.setup();
    const center = await openCenter(user);
    await within(center).findByRole('list', { name: 'Список уведомлений' });

    await user.click(readAllButton(center)!);

    await waitFor(() => expect(bellName('Уведомления')).toBeInTheDocument());
  });
});

describe('NotificationCenter opening in a new tab or window', () => {
  it.each(['Control', 'Meta', 'Shift'])('stays open on %s-click', async (key) => {
    signedIn({ notifications: [makeNotification()], invitations: [invitationToBeta()] });
    server.use(
      http.put(
        '*/api/organizations/:orgId/notifications/:id/read',
        () => new HttpResponse(null, { status: 204 }),
      ),
    );
    const { router } = open();
    const user = userEvent.setup();
    const center = await openCenter(user);
    const invitation = await within(center).findByRole('link', { name: /Глеб приглашает/ });
    const row = await within(center).findByRole('link', { name: /назначает/ });

    await user.keyboard(`{${key}>}`);
    await user.click(invitation);
    await user.click(row);
    await user.keyboard(`{/${key}}`);

    expect(screen.getByRole('dialog', { name: 'Уведомления' })).toBe(center);
    expect(router.state.location.pathname).toBe('/o/acme');
  });
});

describe('NotificationCenter focus after «Прочитать все»', () => {
  it('stays in the center, and Escape gives it back to the bell', async () => {
    const { user, center } = await openThreeUnreadAndInvitation();
    readAllButton(center)!.focus();

    await user.keyboard('{Enter}');

    await waitFor(() => expect(readAllButton(center)).not.toBeInTheDocument());
    expect(center).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Уведомления/ })).toHaveFocus();
  });
});

const invitationsIn = (center: HTMLElement) =>
  within(center).queryByRole('region', { name: 'Приглашения' });

describe('NotificationCenter invitations', () => {
  it('shows the invitation above the list and keeps the badge of the organization switcher', async () => {
    onTestFinished(setViewportWidth(1280));
    signedIn({ invitations: [invitationToBeta()] });
    open();
    const switcher = await screen.findByRole('button', { name: /^Acme/ });
    await waitFor(() => expect(switcher).toHaveTextContent('1'));
    expect(await screen.findByRole('button', { name: 'Уведомления: 1' })).toBeInTheDocument();
    const center = await openCenter();

    const block = await within(center).findByRole('region', { name: 'Приглашения' });
    expect(within(block).getByRole('link', { name: 'Глеб приглашает вас в Beta' })).toHaveAttribute(
      'href',
      '/onboarding',
    );
    const empty = within(center).getByText('Уведомлений пока нет');
    expect(block.compareDocumentPosition(empty)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('does not name an inviter whose account is gone', async () => {
    signedIn({ invitations: [{ ...invitationToBeta(), invitedByName: '' }] });
    open();
    const center = await openCenter();

    expect(
      await within(center).findByRole('link', { name: 'Вас приглашают в Beta' }),
    ).toBeInTheDocument();
  });

  it('opens the onboarding, and a declined invitation is gone from the center and the badge', async () => {
    const invitation = invitationToBeta();
    signedIn();
    let invitations = [invitation];
    server.use(
      http.get('*/api/me/invitations', () => HttpResponse.json(invitations)),
      http.post('*/api/me/invitations/:id/decline', () => {
        invitations = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { router } = open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Уведомления: 1' }));
    const center = await screen.findByRole('dialog', { name: 'Уведомления' });
    await user.click(within(center).getByRole('link', { name: 'Глеб приглашает вас в Beta' }));

    expect(router.state.location.pathname).toBe('/onboarding');
    expect(screen.queryByRole('dialog', { name: 'Уведомления' })).not.toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Отклонить' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Отклонить' })).not.toBeInTheDocument(),
    );

    await act(() => router.navigate('/o/acme'));

    const reopened = await openCenter(user);
    await within(reopened).findByText('Уведомлений пока нет');
    expect(invitationsIn(reopened)).not.toBeInTheDocument();
    expect(bellName('Уведомления')).toBeInTheDocument();
  });

  it('has no invitations block without invitations', async () => {
    signedIn();
    open();
    const center = await openCenter();

    await within(center).findByText('Уведомлений пока нет');
    expect(invitationsIn(center)).not.toBeInTheDocument();
  });

  it('shows the invitation next to the load error of the notifications', async () => {
    signedIn({ invitations: [invitationToBeta()] });
    server.use(notificationsFail());
    open();
    const user = userEvent.setup();
    const center = await openCenter(user);

    await within(center).findByText('Не удалось загрузить уведомления');
    expect(invitationsIn(center)).toHaveTextContent('Глеб приглашает вас в Beta');

    server.use(notificationsAre([makeNotification()]));
    await user.click(within(center).getByRole('button', { name: 'Повторить' }));

    expect(await within(center).findByText('Анна назначает вам задачу')).toBeInTheDocument();
    expect(invitationsIn(center)).toBeInTheDocument();
  });
});

describe('NotificationCenter organizations', () => {
  it('shows only the notifications of the organization in the address', async () => {
    const acme = signedIn();
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta', role: 'member' });
    const lists = {
      [acme.id]: [makeNotification(), makeNotification()],
      [beta.id]: [makeNotification({ type: 'comment_mention' })],
    };
    let releaseBeta = () => {};
    const betaReleased = new Promise<void>((resolve) => (releaseBeta = resolve));
    server.use(
      organizationsAre([acme, beta]),
      http.get('*/api/organizations/:orgId', ({ params }) =>
        HttpResponse.json(makeOrganizationDetail(params.orgId === beta.id ? beta : acme)),
      ),
      http.get('*/api/organizations/:orgId/notifications', async ({ params }) => {
        if (params.orgId === beta.id) await betaReleased;
        const notifications = lists[String(params.orgId)]!;
        return HttpResponse.json({ notifications, unreadCount: notifications.length });
      }),
    );
    const { router } = open();
    const user = userEvent.setup();
    const acmeCenter = await openCenter(user);
    await within(acmeCenter).findAllByText('Анна назначает вам задачу');
    expect(bellName('Уведомления: 2')).toBeInTheDocument();

    await act(() => router.navigate('/o/beta'));
    const loading = await openCenter(user);

    expect(bellName('Уведомления')).toBeInTheDocument();
    expect(loading.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(within(loading).queryByText('Анна назначает вам задачу')).not.toBeInTheDocument();

    releaseBeta();

    expect(
      await within(loading).findByText('Анна упоминает вас в комментарии'),
    ).toBeInTheDocument();
    expect(rowsOf(loading)).toHaveLength(1);
    expect(bellName('Уведомления: 1')).toBeInTheDocument();
  });
});
