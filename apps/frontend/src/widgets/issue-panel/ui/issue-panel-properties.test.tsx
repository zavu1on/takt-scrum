import { commentsAre } from '@/test/comments';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Label } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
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
  issueUpdateFails,
  issueUpdates,
  labelsAre,
  makeIssue,
  makeLabel,
  makeIssueDetail,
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
import type { IssueCard } from '@/entities/issue';
import type { IssueSummary } from '@takt/contracts';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

/** Opens the card of `card` over a backlog that lists `backlog` (the card's own row by default). */
async function openCard(card: IssueCard, backlog: IssueSummary[] = [card]) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, LEAD_ACCESS),
    projectVisitsAccepted(),
    backlogIs(backlog),
    issueDetailIs(card),
    commentsAre([]),
  );
  renderWithProviders(`/o/acme/p/TKT/issues/${card.key}`);
  const panel = await screen.findByRole('dialog');
  await within(panel).findByRole('heading', { level: 2, name: card.title });
  return panel;
}

const value = (panel: HTMLElement, name: string) =>
  within(panel).getByText(name, { selector: 'dt' }).nextElementSibling as HTMLElement;

/** The row of the backlog list, not the card. */
const rowOf = (key: string) =>
  within(screen.getByRole('list', { name: 'Бэклог' }))
    .getByText(key)
    .closest('li') as HTMLElement;

/** What the server keeps: a change of the card reaches the next answers for the card and the backlog. */
const persist =
  (card: IssueCard, rows: IssueSummary[], onUpdate?: (request: UpdateIssueRequest) => void) =>
  (request: UpdateIssueRequest) => {
    onUpdate?.(request);
    const { assigneeId: _assignee, epicId: _epic, labelIds: _labels, ...scalars } = request;
    Object.assign(card, scalars);
    for (const row of rows) if (row.key === card.key) Object.assign(row, scalars);
  };

/** Opens the list of a property and picks an option. */
async function choose(panel: HTMLElement, field: string, option: string | RegExp) {
  const user = userEvent.setup();
  await user.click(within(value(panel, field)).getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: option }));
}

beforeEach(() => {
  server.use(projectMembersAre([]), labelsAre([]));
});

describe('IssuePanel properties', () => {
  it('shows each status by its name and an icon of its own, not by colour only', async () => {
    const icons: string[] = [];
    for (const [status, name] of [
      ['in_progress', 'In Progress'],
      ['review', 'Review'],
      ['done', 'Done'],
    ] as const) {
      const panel = await openCard(makeIssueDetail({ key: 'TKT-1', status }));
      expect(value(panel, 'Статус')).toHaveTextContent(name);
      // The first icon of the value is the one next to the name.
      icons.push(value(panel, 'Статус').querySelector('svg')!.innerHTML);
      cleanup();
    }

    expect(new Set(icons).size).toBe(3);
  });

  it('shows the chosen status and priority at once and sends only the changed field', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', storyPoints: 3 });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      issueUpdates(
        card,
        persist(card, [], (request) => requests.push(request)),
      ),
    );
    const panel = await openCard(card);

    await choose(panel, 'Статус', 'In Progress');
    await choose(panel, 'Приоритет', 'Высокий');

    expect(value(panel, 'Статус')).toHaveTextContent('In Progress');
    expect(value(panel, 'Приоритет')).toHaveTextContent('Высокий');
    await waitFor(() =>
      expect(requests).toEqual([{ status: 'in_progress' }, { priority: 'high' }]),
    );
  });

  it('shows the new estimate in the row and in the totals of the backlog', async () => {
    const first = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', storyPoints: 3 });
    const second = makeIssue({ key: 'TKT-2', title: 'Вход', storyPoints: 5 });
    const rows = [makeIssue({ ...first }), second];
    server.use(issueUpdates(first, persist(first, rows)));
    const panel = await openCard(first, rows);
    expect(await screen.findByText('2 задачи · 8 SP')).toBeInTheDocument();

    await choose(panel, 'Оценка', '5');

    expect(await screen.findByText('2 задачи · 10 SP')).toBeInTheDocument();
    const row = rowOf('TKT-1');
    expect(within(row).getByLabelText('Оценка: 5')).toBeInTheDocument();
  });

  it('shows the new type in the card and in the row', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', type: 'task' });
    const rows = [makeIssue({ ...card })];
    server.use(issueUpdates(card, persist(card, rows)));
    const panel = await openCard(card, rows);

    await choose(panel, 'Тип', 'Bug');

    expect(value(panel, 'Тип')).toHaveTextContent('Bug');
    const row = rowOf('TKT-1');
    expect(within(row).getByText('Bug')).toBeInTheDocument();
  });

  it('shows a dash without a list for the estimate and the epic of an epic', async () => {
    const card = makeIssueDetail({ key: 'TKT-2', title: 'Онбординг', type: 'epic' });
    const panel = await openCard(card);

    for (const field of ['Оценка', 'Эпик']) {
      expect(value(panel, field)).toHaveTextContent('—');
      expect(within(value(panel, field)).queryByRole('combobox')).not.toBeInTheDocument();
    }
  });

  it('rolls the priority back and tells about the failure when the server answers 500', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', priority: 'medium' });
    server.use(issueUpdateFails(500));
    const panel = await openCard(card);

    await choose(panel, 'Приоритет', 'Срочный');

    expect(await screen.findByText('Не удалось сохранить')).toBeInTheDocument();
    await waitFor(() => expect(value(panel, 'Приоритет')).toHaveTextContent('Средний'));
  });

  it('shows the values of the server after two quick saves of different fields both fail', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      status: 'backlog',
      storyPoints: 3,
    });
    const rows = [makeIssue({ ...card })];
    // The server answers late, so the second save starts while the first one is still running.
    server.use(
      http.patch('*/api/organizations/:orgId/projects/:key/issues/:issueRef', async () => {
        await delay(250);
        return HttpResponse.json(
          { statusCode: 500, error: 'Error', message: 'Failed' },
          { status: 500 },
        );
      }),
    );
    const panel = await openCard(card, rows);

    await choose(panel, 'Статус', 'In Progress');
    await choose(panel, 'Оценка', '5');

    await waitFor(() => expect(screen.getAllByText('Не удалось сохранить')).toHaveLength(2), {
      timeout: 3000,
    });
    await waitFor(() => expect(value(panel, 'Статус')).toHaveTextContent('Backlog'));
    expect(value(panel, 'Оценка')).toHaveTextContent('3');
    expect(await screen.findByText('1 задача · 3 SP')).toBeInTheDocument();
  });

  it('explains the epic rule and brings the type back when an estimated task becomes an epic', async () => {
    const card = makeIssueDetail({
      key: 'TKT-1',
      title: 'Настроить CI',
      type: 'task',
      storyPoints: 3,
    });
    server.use(issueUpdateFails(400, 'EPIC_CANNOT_BE_ESTIMATED'));
    const panel = await openCard(card);

    await choose(panel, 'Тип', 'Epic');

    expect(
      await screen.findByText('Уберите оценку, чтобы сделать задачу эпиком'),
    ).toBeInTheDocument();
    await waitFor(() => expect(value(panel, 'Тип')).toHaveTextContent('Task'));
  });

  it('explains the sprint rule and brings the type back when a sprint task becomes an epic', async () => {
    const card = makeIssueDetail({
      key: 'TKT-2',
      title: 'Настроить CI',
      type: 'task',
      sprint: {
        id: '6d2e3f63-7b1b-4b4c-8e72-000000000001',
        number: 1,
        name: 'Спринт 1',
        status: 'planned',
      },
    });
    server.use(issueUpdateFails(400, 'EPIC_CANNOT_BE_IN_SPRINT'));
    const panel = await openCard(card);

    await choose(panel, 'Тип', 'Epic');

    expect(
      await screen.findByText('Перенесите задачу в бэклог, чтобы сделать её эпиком'),
    ).toBeInTheDocument();
    await waitFor(() => expect(value(panel, 'Тип')).toHaveTextContent('Task'));
  });

  it('explains the rule of an epic that has children', async () => {
    const card = makeIssueDetail({ key: 'TKT-2', title: 'Онбординг', type: 'epic' });
    server.use(issueUpdateFails(400, 'EPIC_HAS_CHILDREN'));
    const panel = await openCard(card);

    await choose(panel, 'Тип', 'Story');

    expect(
      await screen.findByText('Нельзя сменить тип эпика, у которого есть задачи'),
    ).toBeInTheDocument();
    await waitFor(() => expect(value(panel, 'Тип')).toHaveTextContent('Epic'));
  });

  it('closes the list on Esc without closing the card', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(value(panel, 'Статус')).getByRole('combobox'));
    await screen.findByRole('option', { name: 'Done' });
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});

describe('IssuePanel assignee', () => {
  const anna = makeProjectMember({ name: 'Анна', role: 'lead' });
  const vera = makeProjectMember({ name: 'Вера', role: 'member' });
  const dina = makeProjectMember({ name: 'Дина', role: 'viewer' });
  const assigneeOf = (id: string) =>
    [anna, vera, dina]
      .filter((member) => member.userId === id)
      .map(({ userId, name, avatarUrl }) => ({ userId, name, avatarUrl }))[0] ?? null;

  it('offers unassigned and the Lead and Member of the project only', async () => {
    server.use(projectMembersAre([anna, vera, dina]));
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }));
    const user = userEvent.setup();

    await user.click(within(value(panel, 'Исполнитель')).getByRole('combobox'));

    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveTextContent('Не назначено');
    expect(options[1]).toHaveTextContent('Анна');
    expect(options[2]).toHaveTextContent('Вера');
    expect(screen.queryByRole('option', { name: /Дина|Борис/ })).not.toBeInTheDocument();
  });

  it('assigns a member and then clears the assignee', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      projectMembersAre([anna, vera, dina]),
      issueUpdates(
        card,
        persist(card, [], (request) => requests.push(request)),
        {
          apply: (request) => ({ assignee: assigneeOf(request.assigneeId ?? '') }),
        },
      ),
    );
    const panel = await openCard(card);

    await choose(panel, 'Исполнитель', 'Вера');
    expect(value(panel, 'Исполнитель')).toHaveTextContent('Вера');
    await choose(panel, 'Исполнитель', /Не назначено/);
    expect(value(panel, 'Исполнитель')).toHaveTextContent('Не назначено');

    await waitFor(() =>
      expect(requests).toEqual([{ assigneeId: vera.userId }, { assigneeId: null }]),
    );
  });

  it('finds a member by the typed name', async () => {
    server.use(projectMembersAre([anna, vera, dina]));
    const panel = await openCard(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }));
    const user = userEvent.setup();

    await user.click(within(value(panel, 'Исполнитель')).getByRole('combobox'));
    await user.type(await screen.findByRole('combobox', { name: 'Найти участника' }), 'вер');

    const found = screen.getAllByRole('option');
    expect(found).toHaveLength(1);
    expect(found[0]).toHaveTextContent('Вера');
  });
});

describe('IssuePanel epic', () => {
  const epic = makeIssue({ key: 'TKT-2', type: 'epic', title: 'Онбординг' });

  it('assigns an epic of the project', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      issueUpdates(
        card,
        persist(card, [], (request) => requests.push(request)),
        {
          apply: (request) => ({
            epic: request.epicId ? { id: epic.id, key: epic.key, title: epic.title } : null,
          }),
        },
      ),
    );
    const panel = await openCard(card, [card, epic]);

    await choose(panel, 'Эпик', 'TKT-2 Онбординг');

    expect(value(panel, 'Эпик')).toHaveTextContent('TKT-2 Онбординг');
    await waitFor(() => expect(requests).toEqual([{ epicId: epic.id }]));
  });

  it('finds an epic by its key and by its title', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const panel = await openCard(card, [
      card,
      epic,
      makeIssue({ key: 'TKT-5', type: 'epic', title: 'Оплата' }),
    ]);
    const user = userEvent.setup();

    await user.click(within(value(panel, 'Эпик')).getByRole('combobox'));
    const search = await screen.findByRole('combobox', { name: 'Найти эпик' });
    await user.type(search, 'tkt-5');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'TKT-5 Оплата',
    ]);
    await user.clear(search);
    await user.type(search, 'онб');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'TKT-2 Онбординг',
    ]);
  });

  it('offers only «Без эпика» in a project without epics', async () => {
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const panel = await openCard(card);
    const user = userEvent.setup();

    await user.click(within(value(panel, 'Эпик')).getByRole('combobox'));

    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent('Без эпика');
  });
});

describe('IssuePanel labels', () => {
  /** The labels of the project on the server, which the answers read and the creation extends. */
  function projectLabels(serverLabels: Label[], onCreate?: (name: string) => Response | undefined) {
    return [
      http.get('*/api/organizations/:orgId/projects/:key/labels', () =>
        HttpResponse.json(serverLabels),
      ),
      http.post('*/api/organizations/:orgId/projects/:key/labels', async ({ request }) => {
        const { name } = (await request.json()) as { name: string };
        const refusal = onCreate?.(name);
        if (refusal) return refusal;
        const label = makeLabel({ name });
        serverLabels.push(label);
        return HttpResponse.json(label, { status: 201 });
      }),
    ];
  }

  const openLabels = async (panel: HTMLElement) => {
    const user = userEvent.setup();
    await user.click(within(value(panel, 'Метки')).getByRole('combobox'));
    return { user, search: await screen.findByRole('combobox', { name: 'Найти метку' }) };
  };

  it('creates the label typed in the list and puts it on the issue', async () => {
    const serverLabels: Label[] = [];
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      ...projectLabels(serverLabels),
      issueUpdates(
        card,
        persist(card, [], (request) => requests.push(request)),
        {
          labels: serverLabels,
        },
      ),
    );
    const panel = await openCard(card);

    const { user, search } = await openLabels(panel);
    await user.type(search, 'backend');
    await user.click(await screen.findByRole('option', { name: 'Создать метку «backend»' }));

    await waitFor(() => expect(within(value(panel, 'Метки')).getByText('backend')).toBeVisible());
    expect(requests).toEqual([{ labelIds: [serverLabels[0]?.id] }]);
    expect(screen.getByRole('option', { name: /^backend/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Создать метку/ })).not.toBeInTheDocument();
  });

  it('puts the existing label on the issue when its name is taken', async () => {
    const taken = makeLabel({ name: 'Backend' });
    const serverLabels: Label[] = [];
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' });
    server.use(
      ...projectLabels(serverLabels, () => {
        // Somebody else created the label after the list was loaded.
        serverLabels.push(taken);
        return HttpResponse.json(
          { statusCode: 409, error: 'Conflict', message: 'taken', code: 'LABEL_NAME_TAKEN' },
          { status: 409 },
        );
      }),
      issueUpdates(card, persist(card, []), { labels: serverLabels }),
    );
    const panel = await openCard(card);

    const { user, search } = await openLabels(panel);
    await user.type(search, 'backend');
    await user.click(await screen.findByRole('option', { name: 'Создать метку «backend»' }));

    await waitFor(() => expect(within(value(panel, 'Метки')).getByText('Backend')).toBeVisible());
    expect(screen.queryByText('Не удалось сохранить')).not.toBeInTheDocument();
  });

  it('offers the existing label and no creation for the same name in another case', async () => {
    const serverLabels = [makeLabel({ name: 'Backend' })];
    const panel = await (async () => {
      server.use(...projectLabels(serverLabels));
      return openCard(makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI' }));
    })();

    const { user, search } = await openLabels(panel);
    await user.type(search, 'backend');

    expect(screen.getByRole('option', { name: /Backend/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Создать метку/ })).not.toBeInTheDocument();
  });

  it('removes a label when its mark is cleared', async () => {
    const backend = makeLabel({ name: 'backend' });
    const card = makeIssueDetail({ key: 'TKT-1', title: 'Настроить CI', labels: [backend] });
    const requests: UpdateIssueRequest[] = [];
    server.use(
      ...projectLabels([backend]),
      issueUpdates(
        card,
        persist(card, [], (request) => requests.push(request)),
        {
          labels: [backend],
        },
      ),
    );
    const panel = await openCard(card);
    expect(value(panel, 'Метки')).toHaveTextContent('backend');

    const { user } = await openLabels(panel);
    await user.click(await screen.findByRole('option', { name: /backend/ }));

    await waitFor(() => expect(value(panel, 'Метки')).toHaveTextContent('Нет меток'));
    expect(requests).toEqual([{ labelIds: [] }]);
  });
});
