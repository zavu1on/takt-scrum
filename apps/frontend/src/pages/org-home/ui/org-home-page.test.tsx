import type { ActiveSprint, MyIssue, OrganizationRole, ProjectSummary } from '@takt/contracts';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { onTestFinished } from 'vitest';
import { server } from '@/test/server';
import { setViewportWidth } from '@/test/viewport';
import { renderWithProviders } from '@/test/render';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { incomingInvitationsAre } from '@/test/invitations';
import { createQueryClient } from '@/app/query-client';
import { commentsAre } from '@/test/comments';
import {
  backlogIs,
  issueDetailIs,
  issueUpdates,
  labelsAre,
  makeIssueDetail,
  makeMyIssue,
  myIssuesAre,
  myIssuesFail,
} from '@/test/issues';
import {
  exampleProjectIsCreated,
  makeProject,
  projectDetailIs,
  projectIsCreated,
  projectKeysAre,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import {
  activeSprintsAre,
  activeSprintsFail,
  makeActiveSprint,
  makeSprintOverview,
  sprintOverviewIs,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';
import {
  checkInIsAccepted,
  checkInSendFails,
  myCheckInIs,
  todayCheckInsAre,
  todayCheckInsFail,
} from '@/test/check-ins';

const member = (userId: string) => ({
  membershipId: `7f1c2a52-6a0e-4a3b-9d61-${userId.padStart(12, '0')}`,
  userId: `3f1c2a52-6a0e-4a3b-9d61-${userId.padStart(12, '0')}`,
  name: `User ${userId}`,
  email: `u${userId}@example.com`,
  avatarUrl: null,
  role: 'member',
  joinedAt: '2026-01-01T00:00:00.000Z',
});

function membersAre(count: number) {
  return http.get('*/api/organizations/:orgId/members', () =>
    HttpResponse.json(Array.from({ length: count }, (_, i) => member(String(i + 1)))),
  );
}

interface Setup {
  role?: OrganizationRole;
  membersCanCreateProjects?: boolean;
  projects?: ProjectSummary[];
  issues?: MyIssue[];
  sprints?: ActiveSprint[];
}

/** Anna opens the home of «Acme», which has one more member. */
function signedIn({
  role = 'owner',
  membersCanCreateProjects = true,
  projects = [makeProject()],
  issues = [],
  sprints = [],
}: Setup = {}) {
  const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role });
  server.use(
    meAs(makeUser({ name: 'Анна' })),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme, { membersCanCreateProjects })),
    projectsAre(projects),
    membersAre(2),
    myIssuesAre(issues),
    activeSprintsAre(sprints),
  );
}

const open = () => renderWithProviders('/o/acme');

const section = (name: string) => screen.findByRole('region', { name });

/** The rows of «Мои задачи», once the issues are loaded. */
async function issueRows() {
  const myIssues = await section('Мои задачи');
  return within(myIssues).findAllByRole('listitem');
}

const myIssues = (count: number) =>
  Array.from({ length: count }, (_, i) => makeMyIssue({ key: `TKT-${i + 1}` }));

/** «Спринт 1» with 2 issues and no points. */
const sprintWith = (doneIssues: number) =>
  makeActiveSprint(
    {},
    { progress: { issues: 2, doneIssues, points: 0, donePoints: 0, unestimatedIssues: 2 } },
  );

/** Anna opens «TKT-1» from the home, sets Done in the card and returns by the sidebar. */
async function closeFromHomeAndReturn(user: UserEvent) {
  await screen.findByText('Задачи: 0 из 2');
  await user.click(await screen.findByRole('link', { name: 'TKT-1 Форма входа' }));
  const panel = await screen.findByRole('dialog');
  const status = await within(panel).findByText('Статус', { selector: 'dt' });
  await user.click(within(status.nextElementSibling as HTMLElement).getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: 'Done' }));
  await user.click(screen.getByRole('link', { name: 'Главная' }));
}

/** The example request that stays unanswered until `answer` is called. */
function heldExample() {
  const example = makeProject({ key: 'PRM', name: 'Пример' });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sent = { requests: 0, answer: () => release() };
  server.use(
    http.post('*/api/organizations/:orgId/projects/example', async () => {
      sent.requests += 1;
      await gate;
      server.use(projectsAre([example]));
      return HttpResponse.json({ key: 'PRM' }, { status: 201 });
    }),
    // What the backlog of the example reads, if the answer takes the user there.
    projectDetailIs(example),
    projectVisitsAccepted(),
    backlogIs([]),
    labelsAre([]),
    projectMembersAre([]),
  );
  return sent;
}

describe('OrgHomePage', () => {
  afterEach(() => vi.useRealTimers());

  it('offers to create the first project and opens its backlog', async () => {
    signedIn({ projects: [] });
    server.use(
      projectKeysAre(),
      projectIsCreated(() => server.use(projectsAre([makeProject({ key: 'TKT' })]))),
    );
    const user = userEvent.setup();
    const { router } = open();

    expect(await screen.findByText('Создайте первый проект')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Мои задачи' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Активные спринты' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Создать проект' }));
    await user.type(await screen.findByLabelText('Название'), 'Takt');
    await user.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/backlog'));
  });

  it('loads the example project and opens its backlog with the project in the sidebar', async () => {
    onTestFinished(setViewportWidth(1280));
    const example = makeProject({ key: 'PRM', name: 'Пример' });
    const locales: string[] = [];
    signedIn({ projects: [] });
    server.use(
      exampleProjectIsCreated('PRM', ({ locale }) => {
        locales.push(locale);
        server.use(projectsAre([example]));
      }),
      projectDetailIs(example),
      // The record of the visit reloads the list too. It never answers, so only the load does.
      http.put('*/api/organizations/:orgId/projects/:key/visit', () => delay('infinite')),
      backlogIs([makeMyIssue({ key: 'PRM-4', title: 'Настроить базу данных занятий' })]),
      labelsAre([]),
      projectMembersAre([]),
    );
    const user = userEvent.setup();
    // The client of the app keeps the empty list fresh, so only an invalidation reads it again.
    const { router } = renderWithProviders('/o/acme', {
      queryClient: createQueryClient(),
      strict: true,
    });

    await user.click(await screen.findByRole('button', { name: 'Загрузить пример' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/PRM/backlog'));
    const sidebar = await screen.findByRole('navigation', { name: 'Организация' });
    expect(await within(sidebar).findByRole('link', { name: /Пример/ })).toBeInTheDocument();
    expect(await screen.findByText('Настроить базу данных занятий')).toBeInTheDocument();
    expect(locales).toEqual(['ru']);
  });

  it('asks for the English example in the English interface', async () => {
    const locales: string[] = [];
    signedIn({ projects: [] });
    server.use(
      meAs(makeUser({ name: 'Anna', locale: 'en' })),
      exampleProjectIsCreated('EXM', ({ locale }) => locales.push(locale)),
      projectDetailIs(makeProject({ key: 'EXM', name: 'Example' })),
      projectVisitsAccepted(),
      backlogIs([]),
      labelsAre([]),
      projectMembersAre([]),
    );
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme', { locale: 'en' });

    await user.click(await screen.findByRole('button', { name: 'Load example' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/EXM/backlog'));
    expect(locales).toEqual(['en']);
  });

  it('sends one request while the example is being created', async () => {
    let requests = 0;
    signedIn({ projects: [] });
    server.use(
      http.post('*/api/organizations/:orgId/projects/example', async () => {
        requests += 1;
        await delay('infinite');
      }),
    );
    const user = userEvent.setup();
    open();

    const button = await screen.findByRole('button', { name: 'Загрузить пример' });
    await user.click(button);
    await waitFor(() => expect(requests).toBe(1));
    expect(button).toBeDisabled();
    expect(button.querySelector('.animate-spin')).not.toBeNull();
    await user.click(button);

    expect(requests).toBe(1);
  });

  it('leaves the user where they went before the example was ready', async () => {
    onTestFinished(setViewportWidth(1280));
    signedIn({ projects: [] });
    const example = heldExample();
    const user = userEvent.setup();
    // The client of the app keeps the empty list fresh, so only an invalidation reads it again.
    const { router } = renderWithProviders('/o/acme', {
      queryClient: createQueryClient(),
      strict: true,
    });

    await user.click(await screen.findByRole('button', { name: 'Загрузить пример' }));
    await waitFor(() => expect(example.requests).toBe(1));
    await act(() => router.navigate('/o/acme/settings/members'));
    act(() => example.answer());

    const sidebar = await screen.findByRole('navigation', { name: 'Организация' });
    expect(await within(sidebar).findByRole('link', { name: /Пример/ })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/settings/members');
  });

  it('does not let the user create a project while the example is being created', async () => {
    signedIn({ projects: [] });
    const example = heldExample();
    const user = userEvent.setup();
    open();

    await user.click(await screen.findByRole('button', { name: 'Загрузить пример' }));
    await waitFor(() => expect(example.requests).toBe(1));

    const home = within(screen.getByRole('main'));
    expect(home.getByRole('button', { name: 'Создать проект' })).toBeDisabled();
  });

  it('keeps the button disabled for a user who left and returned before the answer', async () => {
    onTestFinished(setViewportWidth(1280));
    signedIn({ projects: [] });
    const example = heldExample();
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme', {
      queryClient: createQueryClient(),
      strict: true,
    });

    await user.click(await screen.findByRole('button', { name: 'Загрузить пример' }));
    await waitFor(() => expect(example.requests).toBe(1));
    await act(() => router.navigate('/o/acme/settings/members'));
    await act(() => router.navigate('/o/acme'));

    const button = await screen.findByRole('button', { name: 'Загрузить пример' });
    expect(button).toBeDisabled();
    const home = within(screen.getByRole('main'));
    expect(home.getByRole('button', { name: 'Создать проект' })).toBeDisabled();
    await user.click(button);
    expect(example.requests).toBe(1);

    // The home was mounted anew, so the answer brings its sections instead of the backlog.
    act(() => example.answer());

    expect(await screen.findByRole('region', { name: 'Мои задачи' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Загрузить пример' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('keeps the user on the home and lets them try again after a server error', async () => {
    let requests = 0;
    signedIn({ projects: [] });
    server.use(
      http.post('*/api/organizations/:orgId/projects/example', () => {
        requests += 1;
        return HttpResponse.json(
          { statusCode: 500, error: 'Internal Server Error', message: 'boom' },
          { status: 500 },
        );
      }),
    );
    const user = userEvent.setup();
    const { router } = open();

    const button = await screen.findByRole('button', { name: 'Загрузить пример' });
    await user.click(button);

    expect(
      await screen.findByText('Не удалось загрузить пример. Попробуйте ещё раз'),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
    expect(button).toBeEnabled();
    await user.click(button);
    await waitFor(() => expect(requests).toBe(2));
  });

  it('takes the buttons away from a member who lost the right to create projects', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: 'member' });
    signedIn({ role: 'member', projects: [] });
    server.use(
      organizationsAre([acme]),
      organizationDetailIs(makeOrganizationDetail(acme, { membersCanCreateProjects: true })),
      http.post('*/api/organizations/:orgId/projects/example', () => {
        // The flag was switched off after the page had been loaded.
        server.use(
          organizationDetailIs(makeOrganizationDetail(acme, { membersCanCreateProjects: false })),
        );
        return HttpResponse.json(
          {
            statusCode: 403,
            error: 'Forbidden',
            message: 'Forbidden',
            code: 'PROJECT_CREATION_FORBIDDEN',
          },
          { status: 403 },
        );
      }),
    );
    const user = userEvent.setup();
    const { router } = open();

    await user.click(await screen.findByRole('button', { name: 'Загрузить пример' }));

    expect(await screen.findByText('Недостаточно прав для создания проекта')).toBeInTheDocument();
    expect(await screen.findByText('Проектов пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Загрузить пример' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать проект' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('greets the user by name under the name of the organization', async () => {
    server.use(
      meAs(makeUser({ name: 'Анна' })),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
      membersAre(2),
    );
    renderWithProviders('/o/acme');
    expect(await screen.findByText('Здравствуйте, Анна!')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Acme' })).toBeInTheDocument();
  });

  it('asks for the first project when every project is archived', async () => {
    signedIn({ projects: [makeProject({ key: 'OLD', archivedAt: '2026-05-01T10:00:00.000Z' })] });
    open();
    expect(await screen.findByText('Создайте первый проект')).toBeInTheDocument();
  });

  it('tells a member without the right who can create the first project', async () => {
    signedIn({ role: 'member', membersCanCreateProjects: false, projects: [] });
    open();
    expect(await screen.findByText('Проектов пока нет')).toBeInTheDocument();
    expect(
      screen.getByText('Проект может создать владелец или администратор организации'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать проект' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Загрузить пример' })).not.toBeInTheDocument();
  });

  it('shows everything about an issue of mine in its row', async () => {
    signedIn({
      issues: [
        makeMyIssue({
          key: 'TKT-1',
          type: 'story',
          title: 'Форма входа',
          priority: 'high',
          storyPoints: 5,
          status: 'in_progress',
          activeSprint: { number: 1, name: 'Спринт 1' },
        }),
      ],
    });
    open();
    const [row] = await issueRows();
    const inRow = within(row!);
    expect(inRow.getByRole('link')).toHaveTextContent('TKT-1 Форма входа');
    expect(inRow.getByText('Story')).toBeInTheDocument();
    expect(inRow.getByText('In Progress')).toBeInTheDocument();
    expect(inRow.getByRole('img', { name: 'Приоритет: Высокий' })).toBeInTheDocument();
    expect(inRow.getByLabelText('Оценка: 5')).toHaveTextContent('5');
    expect(inRow.getByText('Спринт 1')).toBeInTheDocument();
    expect(inRow.queryByText('Заблокировано')).not.toBeInTheDocument();
  });

  it('marks a blocked issue', async () => {
    signedIn({
      issues: [
        makeMyIssue({ key: 'TKT-1', blocker: { reason: 'Ждём доступ', blockingIssue: null } }),
      ],
    });
    open();
    const [row] = await issueRows();
    expect(within(row!).getByText('Заблокировано')).toBeInTheDocument();
  });

  it('keeps the order of the server', async () => {
    signedIn({
      issues: [
        makeMyIssue({ key: 'WEB-2', projectKey: 'WEB', priority: 'low' }),
        makeMyIssue({ key: 'TKT-9', priority: 'urgent' }),
        makeMyIssue({ key: 'TKT-1', priority: 'high' }),
      ],
    });
    open();
    const rows = await issueRows();
    expect(rows.map((row) => within(row).getByRole('link').textContent?.split(' ')[0])).toEqual([
      'WEB-2',
      'TKT-9',
      'TKT-1',
    ]);
  });

  it('says that there are no open issues', async () => {
    signedIn({ issues: [] });
    open();
    const mine = await section('Мои задачи');
    expect(await within(mine).findByText('Незакрытых задач нет')).toBeInTheDocument();
    expect(within(mine).queryByRole('list')).not.toBeInTheDocument();
  });

  it.each([
    ['a click', async (user: UserEvent, link: HTMLElement) => user.click(link)],
    [
      'Enter',
      async (user: UserEvent, link: HTMLElement) => {
        link.focus();
        await user.keyboard('{Enter}');
      },
    ],
  ])('opens the card of my issue on %s', async (_how, activate) => {
    const web = makeProject({ key: 'WEB', name: 'Сайт' });
    const card = makeIssueDetail({ key: 'WEB-1', title: 'Новый лендинг' });
    signedIn({
      projects: [web],
      issues: [makeMyIssue({ key: 'WEB-1', projectKey: 'WEB', title: card.title })],
    });
    server.use(
      projectDetailIs(web),
      projectVisitsAccepted(),
      backlogIs([card]),
      issueDetailIs(card),
      commentsAre([]),
      projectMembersAre([]),
      labelsAre([]),
    );
    const user = userEvent.setup();
    const { router } = open();
    const [row] = await issueRows();

    await activate(user, within(row!).getByRole('link'));

    const panel = await screen.findByRole('dialog');
    expect(
      await within(panel).findByRole('heading', { level: 2, name: 'Новый лендинг' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme/p/WEB/issues/WEB-1');
  });

  it('shows the first 10 of 12 issues and the rest on demand', async () => {
    signedIn({ issues: myIssues(12) });
    const user = userEvent.setup();
    const { router } = open();
    expect(await issueRows()).toHaveLength(10);

    await user.click(screen.getByRole('button', { name: 'Показать все (12)' }));

    const rows = await issueRows();
    expect(rows).toHaveLength(12);
    expect(screen.queryByRole('button', { name: /Показать все/ })).not.toBeInTheDocument();
    expect(within(rows[10]!).getByRole('link')).toHaveFocus();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('shows 10 issues without the button', async () => {
    signedIn({ issues: myIssues(10) });
    open();
    expect(await issueRows()).toHaveLength(10);
    expect(screen.queryByRole('button', { name: /Показать все/ })).not.toBeInTheDocument();
  });

  it('shows the project, goal and progress of an active sprint on its card', async () => {
    signedIn({
      sprints: [
        makeActiveSprint(
          {},
          {
            progress: {
              issues: 3,
              doneIssues: 1,
              points: 8,
              donePoints: 5,
              unestimatedIssues: 0,
            },
          },
        ),
      ],
    });
    open();
    const sprints = await section('Активные спринты');
    const [card] = await within(sprints).findAllByRole('listitem');
    const inCard = within(card!);
    expect(inCard.getByRole('link', { name: 'TKT Спринт 1' })).toBeInTheDocument();
    expect(inCard.getByText('Takt')).toBeInTheDocument();
    expect(inCard.getByText('Запустить онбординг')).toBeInTheDocument();
    expect(inCard.getByRole('progressbar', { name: 'Задачи: 1 из 3' })).toBeInTheDocument();
    expect(inCard.getByRole('progressbar', { name: 'SP: 5 из 8' })).toBeInTheDocument();
    expect(inCard.getByText('Задачи: 1 из 3')).toBeInTheDocument();
    expect(inCard.getByText('SP: 5 из 8')).toBeInTheDocument();
    expect(inCard.getAllByRole('link')).toHaveLength(1);
  });

  it('counts the days to the end of a sprint in the time zone of the organization', async () => {
    // It is already 11 January in Moscow.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-01-10T21:30:00Z'));
    signedIn({ sprints: [makeActiveSprint()] });
    open();
    const sprints = await section('Активные спринты');
    expect(await within(sprints).findByText('Осталось 6 дн.')).toBeInTheDocument();
  });

  it('says that there are no active sprints', async () => {
    signedIn({ sprints: [] });
    open();
    const sprints = await section('Активные спринты');
    expect(await within(sprints).findByText('Активных спринтов нет')).toBeInTheDocument();
    expect(within(sprints).queryByRole('list')).not.toBeInTheDocument();
  });

  it('opens the sprint of the chosen project when two sprints have the same name', async () => {
    const web = makeProject({ key: 'WEB', name: 'Сайт' });
    signedIn({
      projects: [makeProject({ key: 'TKT' }), web],
      sprints: [makeActiveSprint(), makeActiveSprint({ key: 'WEB', name: 'Сайт' })].map(
        (card, i) => ({
          ...card,
          sprint: { ...card.sprint, id: `${card.sprint.id.slice(0, -1)}${i}` },
        }),
      ),
    });
    server.use(
      projectDetailIs(web),
      projectVisitsAccepted(),
      sprintOverviewIs(makeSprintOverview()),
    );
    const user = userEvent.setup();
    const { router } = open();
    const sprints = await section('Активные спринты');

    await user.click(await within(sprints).findByRole('link', { name: 'WEB Спринт 1' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/WEB/sprints/1');
    expect(await screen.findByRole('heading', { level: 2, name: 'Спринт 1' })).toBeInTheDocument();
  });

  it('shows the error of my issues next to the sprints and loads them on «Повторить»', async () => {
    signedIn({ sprints: [makeActiveSprint()] });
    server.use(myIssuesFail());
    const user = userEvent.setup();
    open();

    const mine = await section('Мои задачи');
    expect(await within(mine).findByText('Не удалось загрузить задачи')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'TKT Спринт 1' })).toBeInTheDocument();

    server.use(myIssuesAre([makeMyIssue({ key: 'TKT-1' })]));
    await user.click(within(mine).getByRole('button', { name: 'Повторить' }));

    expect(await issueRows()).toHaveLength(1);
    expect(screen.queryByText('Не удалось загрузить задачи')).not.toBeInTheDocument();
  });

  it('shows the error of the sprints next to my issues', async () => {
    signedIn({ issues: myIssues(1) });
    server.use(activeSprintsFail());
    open();

    const sprints = await section('Активные спринты');
    expect(await within(sprints).findByText('Не удалось загрузить спринты')).toBeInTheDocument();
    expect(within(sprints).getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(await issueRows()).toHaveLength(1);
  });

  it.each([
    ['the projects', '*/api/organizations/:orgId/projects'],
    ['the organization settings', '*/api/organizations/:orgId'],
  ])('shows one error instead of both sections when %s fail to load', async (_what, path) => {
    signedIn({ projects: [] });
    // The server recovers after the first request. The sidebar shares that request.
    server.use(
      http.get(path, () => HttpResponse.json({ message: 'Failed' }, { status: 500 }), {
        once: true,
      }),
    );
    const user = userEvent.setup();
    open();

    expect(await screen.findByText('Не удалось загрузить главную')).toBeInTheDocument();
    expect(screen.queryByText('Создайте первый проект')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Мои задачи' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Активные спринты' })).not.toBeInTheDocument();

    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Создайте первый проект')).toBeInTheDocument();
  });

  it.each([
    ['Мои задачи', '*/api/organizations/:orgId/my-issues', 'Активные спринты'],
    ['Активные спринты', '*/api/organizations/:orgId/active-sprints', 'Мои задачи'],
  ])('shows the skeleton of «%s» while it loads for the first time', async (slow, path, other) => {
    signedIn();
    server.use(http.get(path, () => delay('infinite')));
    open();

    const loading = await section(slow);
    expect(loading).toHaveAttribute('aria-busy', 'true');
    const loaded = await section(other);
    await waitFor(() => expect(loaded).toHaveAttribute('aria-busy', 'false'));
  });

  it('shows a skeleton while the projects load', async () => {
    signedIn();
    server.use(http.get('*/api/organizations/:orgId/projects', () => delay('infinite')));
    open();

    await screen.findByRole('heading', { level: 1, name: 'Acme' });
    expect(within(screen.getByRole('main')).getByTestId('home-skeleton')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.queryByRole('heading', { name: 'Мои задачи' })).not.toBeInTheDocument();
  });

  it('shows the closed issue and the sprint progress anew when Anna comes back', async () => {
    // A wide screen, where the sidebar stays next to the page.
    onTestFinished(setViewportWidth(1280));
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа', status: 'in_progress' });
    const tkt = makeProject({ key: 'TKT' });
    signedIn({
      projects: [tkt],
      issues: [makeMyIssue({ key: 'TKT-1', title: card.title })],
      sprints: [sprintWith(0)],
    });
    server.use(
      projectDetailIs(tkt),
      projectVisitsAccepted(),
      backlogIs([card]),
      issueDetailIs(card),
      issueUpdates(card, () => server.use(myIssuesAre([]), activeSprintsAre([sprintWith(1)]))),
      commentsAre([]),
      projectMembersAre([]),
      labelsAre([]),
    );
    const user = userEvent.setup();
    // The client of the app keeps data fresh for a while, so only the home queries read it anew.
    const { router } = renderWithProviders('/o/acme', { queryClient: createQueryClient() });
    await closeFromHomeAndReturn(user);

    expect(await screen.findByText('Задачи: 1 из 2')).toBeInTheDocument();
    expect(await screen.findByText('Незакрытых задач нет')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'TKT-1 Форма входа' })).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('updates the home when the change is saved after Anna has come back', async () => {
    onTestFinished(setViewportWidth(1280));
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Форма входа', status: 'in_progress' });
    const tkt = makeProject({ key: 'TKT' });
    signedIn({ projects: [tkt] });
    let saved = false;
    let save!: () => void;
    const held = new Promise<void>((resolve) => (save = resolve));
    const reads = { issues: 0, sprints: 0 };
    server.use(
      projectDetailIs(tkt),
      projectVisitsAccepted(),
      backlogIs([card]),
      issueDetailIs(card),
      commentsAre([]),
      projectMembersAre([]),
      labelsAre([]),
      http.get('*/api/organizations/:orgId/my-issues', () => {
        reads.issues += 1;
        const issues = saved ? [] : [makeMyIssue({ key: 'TKT-1', title: card.title })];
        return HttpResponse.json({ issues });
      }),
      http.get('*/api/organizations/:orgId/active-sprints', () => {
        reads.sprints += 1;
        return HttpResponse.json({ sprints: [sprintWith(saved ? 1 : 0)] });
      }),
      http.patch('*/api/organizations/:orgId/projects/:key/issues/:issueRef', async () => {
        await held;
        saved = true;
        return HttpResponse.json({ ...card, status: 'done' });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders('/o/acme', { queryClient: createQueryClient() });
    await closeFromHomeAndReturn(user);
    // The home has read the data as it was before the save.
    await waitFor(() => expect(reads).toEqual({ issues: 2, sprints: 2 }));
    expect(screen.getByText('Задачи: 0 из 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'TKT-1 Форма входа' })).toBeInTheDocument();

    save();

    expect(await screen.findByText('Задачи: 1 из 2')).toBeInTheDocument();
    expect(await screen.findByText('Незакрытых задач нет')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'TKT-1 Форма входа' })).not.toBeInTheDocument();
  });

  it('reads my issues again when the home is opened again', async () => {
    onTestFinished(setViewportWidth(1280));
    signedIn({ issues: [makeMyIssue({ key: 'TKT-1' })] });
    const user = userEvent.setup();
    renderWithProviders('/o/acme', { queryClient: createQueryClient() });
    expect(await issueRows()).toHaveLength(1);
    // Another member assigns one more issue to Anna.
    server.use(myIssuesAre(myIssues(2)));

    await user.click(screen.getByRole('link', { name: 'Проекты' }));
    await screen.findByRole('heading', { level: 1, name: 'Проекты' });
    await user.click(screen.getByRole('link', { name: 'Главная' }));

    await waitFor(async () => expect(await issueRows()).toHaveLength(2));
  });

  it('closes the «Новый проект» dialog when the organization changes', async () => {
    const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
    const beta = makeOrganizationItem({ name: 'Beta', slug: 'beta' });
    server.use(
      meAs(makeUser()),
      organizationsAre([acme, beta]),
      visitsAccepted(),
      http.get('*/api/organizations/:orgId', ({ params }) =>
        HttpResponse.json(makeOrganizationDetail(params.orgId === acme.id ? acme : beta)),
      ),
      projectsAre([]),
      membersAre(2),
      projectKeysAre(),
      incomingInvitationsAre([]),
    );
    const user = userEvent.setup();
    // Beta is opened first, so its data is cached when Anna goes back to it.
    const { router } = renderWithProviders('/o/beta', { queryClient: createQueryClient() });
    await screen.findByText('Создайте первый проект');
    await act(() => router.navigate('/o/acme'));
    await user.click(await screen.findByRole('button', { name: 'Создать проект' }));
    expect(await screen.findByRole('dialog', { name: 'Новый проект' })).toBeInTheDocument();

    await act(() => router.navigate(-1));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Beta', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('suggests inviting colleagues when the user is the only member', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
      membersAre(1),
    );
    renderWithProviders('/o/acme');
    const link = await screen.findByRole('link', { name: 'Пригласить коллег' });
    expect(link).toHaveAttribute('href', '/o/acme/settings/invitations');
  });

  it('shows no suggestion when there are colleagues', async () => {
    server.use(
      meAs(makeUser()),
      organizationsAre([makeOrganizationItem({ name: 'Acme', slug: 'acme' })]),
      visitsAccepted(),
      membersAre(2),
    );
    renderWithProviders('/o/acme');
    await screen.findByRole('heading', { name: 'Acme' });
    await vi.waitFor(() =>
      expect(screen.queryByRole('link', { name: 'Пригласить коллег' })).toBeNull(),
    );
    expect(screen.queryByText(/единственный участник/)).not.toBeInTheDocument();
  });
});

/** «Спринт 1» of `TKT` and of `WEB`, which are two different sprints. */
function twoSprints(): [ActiveSprint, ActiveSprint] {
  const tkt = makeActiveSprint();
  const web = makeActiveSprint({ key: 'WEB', name: 'Сайт' });
  return [tkt, { ...web, sprint: { ...web.sprint, id: '6d2e3f63-7b1b-4b4c-8e72-000000000702' } }];
}

/** The cards of «Активные спринты», once they are loaded. */
async function sprintCards() {
  const sprints = await section('Активные спринты');
  return within(sprints).findAllByRole('listitem');
}

/** Waits until everything on the home has been read, also the state of the check-ins. */
async function loadedCard({ queryClient }: ReturnType<typeof open>) {
  const [card] = await sprintCards();
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  return within(card!);
}

describe('OrgHomePage: Pulse on the cards', () => {
  it('shows the score and the zone of each sprint with its own icon and without motion', async () => {
    const [tkt, web] = twoSprints();
    signedIn({
      sprints: [
        { ...tkt, pulse: { score: 83, zone: 'steady' } },
        { ...web, pulse: { score: 59, zone: 'skip' } },
      ],
    });
    server.use(todayCheckInsAre([]));
    open();
    const cards = await sprintCards();

    const lines = [
      within(cards[0]!).getByText('Пульс: 83 из 100 · Ровный ритм'),
      within(cards[1]!).getByText('Пульс: 59 из 100 · Сбивка'),
    ];
    const [steady, skip] = lines.map((line) => line.querySelector('svg'));
    expect(steady).toHaveAttribute('aria-hidden', 'true');
    expect(steady!.innerHTML).not.toBe(skip!.innerHTML);
    for (const card of cards) {
      expect(card.querySelector('[class*="animate-"], [style*="animation"]')).toBeNull();
    }
  });
});

describe('OrgHomePage: check-in on the cards', () => {
  it('marks the sent check-in of one sprint and offers the other', async () => {
    const [tkt, web] = twoSprints();
    signedIn({ sprints: [tkt, web] });
    server.use(
      todayCheckInsAre([
        { sprintId: tkt.sprint.id, state: 'sent' },
        { sprintId: web.sprint.id, state: 'available' },
      ]),
    );
    open();
    const [sent, available] = await sprintCards();

    expect(await within(sent!).findByText('Чек-ин пройден')).toBeInTheDocument();
    expect(within(sent!).queryByRole('button')).not.toBeInTheDocument();
    const button = within(available!).getByRole('button', { name: 'Чек-ин: WEB, Спринт 1' });
    expect(button).toHaveTextContent('Чек-ин');
    expect(within(available!).queryByText('Чек-ин пройден')).not.toBeInTheDocument();
    // The button is not a part of the link to the sprint.
    expect(within(available!).getByRole('link')).not.toContainElement(button);
  });

  // The server leaves a sprint out for a Viewer of its project and on a day that is not working.
  it.each(['a Viewer of the project', 'a day that is not a working one'])(
    'has neither the button nor the mark for %s',
    async () => {
      signedIn({ role: 'member', sprints: [makeActiveSprint()] });
      server.use(todayCheckInsAre([]));
      const card = await loadedCard(open());
      expect(card.queryByRole('button')).not.toBeInTheDocument();
      expect(card.queryByText('Чек-ин пройден')).not.toBeInTheDocument();
    },
  );

  it('offers the check-in to an Admin who is not a member of the project', async () => {
    signedIn({
      role: 'admin',
      sprints: [makeActiveSprint()],
    });
    server.use(todayCheckInsAre([{ sprintId: makeActiveSprint().sprint.id, state: 'available' }]));
    const card = await loadedCard(open());
    expect(card.getByRole('button', { name: 'Чек-ин: TKT, Спринт 1' })).toBeInTheDocument();
  });

  it('keeps the cards without any message when the state of the check-ins does not load', async () => {
    signedIn({ sprints: [makeActiveSprint()] });
    server.use(todayCheckInsFail(500));
    const card = await loadedCard(open());
    expect(card.getByRole('link', { name: 'TKT Спринт 1' })).toBeInTheDocument();
    expect(card.queryByRole('button')).not.toBeInTheDocument();
    expect(card.queryByText('Чек-ин пройден')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('OrgHomePage: sending a check-in', () => {
  const sprintId = makeActiveSprint().sprint.id;
  const CHECK_IN_BUTTON = 'Чек-ин: TKT, Спринт 1';

  /** Anna sees «Спринт 1» of `TKT` with the button and can open the page of the sprint. */
  function canCheckIn() {
    const tkt = makeProject();
    signedIn({ projects: [tkt], sprints: [makeActiveSprint()] });
    server.use(
      todayCheckInsAre([{ sprintId, state: 'available' }]),
      projectDetailIs(tkt),
      projectVisitsAccepted(),
      sprintOverviewIs(makeSprintOverview()),
    );
  }

  /** The server stores the check-in and tells about it from then on. */
  const sendingWorks = () =>
    checkInIsAccepted(() => server.use(todayCheckInsAre([{ sprintId, state: 'sent' }])));

  async function openForm(user: UserEvent) {
    await user.click(await screen.findByRole('button', { name: CHECK_IN_BUTTON }));
    const form = within(await screen.findByRole('dialog', { name: 'Чек-ин' }));
    await form.findByRole('textbox', { name: 'Что сделал' });
    return form;
  }

  async function send(user: UserEvent, form: Awaited<ReturnType<typeof openForm>>) {
    await user.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Сделал форму входа');
    await user.type(form.getByRole('textbox', { name: 'Что планирую' }), 'Описать API');
    await user.click(form.getByRole('radio', { name: '4 из 5' }));
    await user.click(form.getByRole('button', { name: 'Отправить' }));
  }

  it('sends the check-in without leaving the home and marks the card', async () => {
    canCheckIn();
    server.use(...sendingWorks());
    const user = userEvent.setup();
    const { router, queryClient } = open();
    const form = await openForm(user);
    expect(router.state.location.pathname).toBe('/o/acme');

    await send(user, form);

    expect(await screen.findByText('Чек-ин отправлен')).toBeInTheDocument();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    const [card] = await sprintCards();
    expect(within(card!).getByText('Чек-ин пройден')).toBeInTheDocument();
    expect(within(card!).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(card!).getByRole('link', { name: 'TKT Спринт 1' })).toHaveFocus(),
    );
    expect(router.state.location.pathname).toBe('/o/acme');
  });

  it('reads the Pulse of the card again after a check-in without blocked issues', async () => {
    canCheckIn();
    const cardWith = (score: number) => makeActiveSprint({}, { pulse: { score, zone: 'skip' } });
    server.use(activeSprintsAre([cardWith(59)]));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      ...checkInIsAccepted(() =>
        server.use(
          todayCheckInsAre([{ sprintId, state: 'sent' }]),
          http.get('*/api/organizations/:orgId/active-sprints', async () => {
            await released;
            return HttpResponse.json({ sprints: [cardWith(65)] });
          }),
        ),
      ),
    );
    const user = userEvent.setup();
    open();
    expect(await screen.findByText('Пульс: 59 из 100 · Сбивка')).toBeInTheDocument();

    await send(user, await openForm(user));
    expect(await screen.findByText('Чек-ин пройден')).toBeInTheDocument();
    // The old score stays on the card while the new one loads.
    expect(screen.getByText('Пульс: 59 из 100 · Сбивка')).toBeInTheDocument();
    release();

    expect(await screen.findByText('Пульс: 65 из 100 · Сбивка')).toBeInTheDocument();
  });

  it.each([
    ['forbids the check-in', false],
    ['drops the completed sprint', true],
  ])('keeps the form with its answers when a refetch %s', async (_what, completed) => {
    canCheckIn();
    const user = userEvent.setup();
    const { queryClient } = open();
    const form = await openForm(user);
    await user.type(form.getByRole('textbox', { name: 'Что сделал' }), 'Сделал форму входа');
    server.use(todayCheckInsAre([]), ...(completed ? [activeSprintsAre([])] : []));

    // What a focus of the window does: every query on the screen is read again.
    await act(() => queryClient.invalidateQueries());

    expect(screen.getByRole('dialog', { name: 'Чек-ин' })).toBeInTheDocument();
    expect(form.getByRole('textbox', { name: 'Что сделал' })).toHaveValue('Сделал форму входа');
    await user.click(form.getByRole('button', { name: 'Отмена' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: CHECK_IN_BUTTON })).not.toBeInTheDocument();
    expect(screen.queryAllByText('Активных спринтов нет')).toHaveLength(completed ? 1 : 0);
  });

  it('marks the card and focuses its link when the check-in was sent from another tab', async () => {
    canCheckIn();
    server.use(checkInSendFails(409, 'CHECK_IN_ALREADY_SENT'));
    const user = userEvent.setup();
    open();
    const form = await openForm(user);
    server.use(todayCheckInsAre([{ sprintId, state: 'sent' }]));

    await send(user, form);

    expect(await screen.findByText('Чек-ин за сегодня уже отправлен')).toBeInTheDocument();
    expect(await screen.findByText('Чек-ин пройден')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('link', { name: 'TKT Спринт 1' })).toHaveFocus());
  });

  it('drops the card and says why when the sprint is completed already', async () => {
    canCheckIn();
    server.use(checkInSendFails(409, 'SPRINT_NOT_ACTIVE'));
    const user = userEvent.setup();
    open();
    const form = await openForm(user);
    server.use(todayCheckInsAre([]), activeSprintsAre([]));

    await send(user, form);

    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    expect(await screen.findByText('Активных спринтов нет')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows the answers on the sprint page after a check-in from the home', async () => {
    canCheckIn();
    server.use(...sendingWorks());
    const user = userEvent.setup();
    const { router } = renderWithProviders('/o/acme', { queryClient: createQueryClient() });
    await send(user, await openForm(user));
    await screen.findByText('Чек-ин пройден');

    await user.click(screen.getByRole('link', { name: 'TKT Спринт 1' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
    const answers = await screen.findByRole('region', { name: 'Мой чек-ин' });
    expect(within(answers).getByText('Сделал форму входа')).toBeInTheDocument();
    expect(within(answers).getByText('Описать API')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Чек-ин' })).not.toBeInTheDocument();
  });

  it('marks the card after a check-in from the page of the sprint', async () => {
    // A wide screen, where the sidebar stays next to the page.
    onTestFinished(setViewportWidth(1280));
    canCheckIn();
    // The handler of `mine` in `sendingWorks` goes first, so it wins over this one.
    server.use(...sendingWorks(), myCheckInIs());
    const user = userEvent.setup();
    renderWithProviders('/o/acme', { queryClient: createQueryClient() });
    await user.click(await screen.findByRole('link', { name: 'TKT Спринт 1' }));
    await user.click(await screen.findByRole('button', { name: 'Чек-ин' }));
    const form = within(await screen.findByRole('dialog', { name: 'Чек-ин' }));
    await form.findByRole('textbox', { name: 'Что сделал' });
    await send(user, form);
    await screen.findByRole('region', { name: 'Мой чек-ин' });

    await user.click(screen.getByRole('link', { name: 'Главная' }));

    const [card] = await sprintCards();
    expect(await within(card!).findByText('Чек-ин пройден')).toBeInTheDocument();
    expect(within(card!).queryByRole('button')).not.toBeInTheDocument();
  });
});

const zoneLine = async (zone: string) =>
  within(await section('Активные спринты')).findByText(new RegExp(zone));

const iconOf = (line: HTMLElement) => line.querySelector('svg')!.innerHTML;

describe('OrgHomePage: zones of the Pulse', () => {
  it('names the zone of each active sprint in words and shows its icon, not the colour only', async () => {
    signedIn({
      sprints: [
        makeActiveSprint({}, { pulse: { score: 92, zone: 'steady' } }),
        makeActiveSprint({ key: 'WEB', name: 'Сайт' }, { pulse: { score: 70, zone: 'skip' } }),
      ],
    });
    open();

    const steady = await zoneLine('Ровный ритм');
    const skip = await zoneLine('Сбивка');

    expect(iconOf(steady)).not.toBe(iconOf(skip));
  });
});
