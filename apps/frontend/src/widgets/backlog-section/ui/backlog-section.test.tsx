import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CreateIssueRequest, IssueSummary, MoveIssueRequest } from '@takt/contracts';
import { delay, http, HttpResponse } from 'msw';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  backlogFails,
  backlogIs,
  issueCreationFails,
  issueIsCreated,
  issueIsMoved,
  issueMoveFails,
  labelsAre,
  makeLabel,
  makeIssue,
} from '@/test/issues';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  makeProjectMember,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { moveIssue } from '@/entities/issue';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import type { ProjectAccess } from '@takt/contracts';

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

const section = () => screen.findByRole('region', { name: 'Бэклог' });

/** Picks values of a filter of the bar, like «Тип», and closes the list. */
async function choose(filter: string, ...values: (string | RegExp)[]) {
  await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${filter}`) }));
  for (const name of values) await userEvent.click(await screen.findByRole('option', { name }));
  await userEvent.keyboard('{Escape}');
}

const listedKeys = () =>
  within(screen.getByRole('list', { name: 'Бэклог' }))
    .queryAllByRole('listitem')
    .map((row) => /TKT-\d+/.exec(row.textContent ?? '')?.[0]);

describe('BacklogSection', () => {
  it('lists the issues in the order of the backlog with the totals', async () => {
    signedIn();
    server.use(
      backlogIs([
        makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход', storyPoints: 5 }),
        makeIssue({ key: 'TKT-2', type: 'story', title: 'Онбординг' }),
      ]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    const list = await screen.findByRole('list', { name: 'Бэклог' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Bug TKT-1 Падает вход 5');
    expect(rows[1]).toHaveTextContent('Story TKT-2 Онбординг');
    expect(within(rows[1]!).queryByLabelText(/Оценка/)).not.toBeInTheDocument();
    expect(within(await section()).getByRole('heading', { name: 'Бэклог' })).toBeInTheDocument();
    expect(await screen.findByText('2 задачи · 5 SP')).toBeInTheDocument();
  });

  it('counts issues without an estimate and epics in the header', async () => {
    signedIn();
    server.use(
      backlogIs([
        makeIssue({ storyPoints: 3 }),
        makeIssue({ storyPoints: 5 }),
        makeIssue(),
        makeIssue({ type: 'epic' }),
      ]),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await screen.findByText('4 задачи · 8 SP')).toBeInTheDocument();
  });

  it('shows a busy skeleton while the backlog loads', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/backlog', () => new Promise(() => {})),
    );
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await section()).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('list', { name: 'Бэклог' })).not.toBeInTheDocument();
  });

  it('retries after a load error', async () => {
    signedIn();
    server.use(backlogFails());
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await screen.findByText('Не удалось загрузить бэклог')).toBeInTheDocument();
    server.use(backlogIs([makeIssue({ key: 'TKT-1', title: 'Первая' })]));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Первая')).toBeInTheDocument();
  });

  it('tells a Lead about the N hotkey in an empty backlog', async () => {
    signedIn();
    server.use(backlogIs([]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await screen.findByText('Бэклог пуст. Нажмите', { exact: false })).toHaveTextContent(
      'Бэклог пуст. Нажмите N, чтобы создать задачу',
    );
    expect(screen.getByText('0 задач · 0 SP')).toBeInTheDocument();
  });

  it('shows a Viewer an empty backlog without the hint', async () => {
    signedIn(VIEWER);
    server.use(backlogIs([]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    const text = await screen.findByText('Бэклог пуст');
    expect(text).toHaveTextContent(/^Бэклог пуст$/);
    expect(screen.queryByText('N')).not.toBeInTheDocument();
  });

  it('shows no hint about N in an empty backlog when the hotkeys are off', async () => {
    localStorage.setItem('takt-hotkeys', 'off');
    signedIn();
    server.use(backlogIs([]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    const text = await screen.findByText('Бэклог пуст');
    expect(text).toHaveTextContent(/^Бэклог пуст$/);
    expect(screen.queryByText('N')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Создать задачу' })).toBeInTheDocument();
  });

  it('shows a Viewer the issues and the totals without «Создать задачу»', async () => {
    signedIn(VIEWER);
    server.use(backlogIs([makeIssue({ key: 'TKT-1', title: 'Первая', storyPoints: 2 })]));
    renderWithProviders('/o/acme/p/TKT/backlog');
    expect(await screen.findByText('Первая')).toBeInTheDocument();
    expect(screen.getByText('1 задача · 2 SP')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Создать задачу' })).not.toBeInTheDocument();
  });

  describe('filters', () => {
    it('shows only the issues of the two chosen types', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1', type: 'bug' }),
          makeIssue({ key: 'TKT-2', type: 'story' }),
          makeIssue({ key: 'TKT-3', type: 'task' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-3');
      await choose('Тип', 'Bug', 'Story');
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1', 'TKT-2']));
    });

    it('combines the type with the priority', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1', type: 'bug', priority: 'high' }),
          makeIssue({ key: 'TKT-2', type: 'bug', priority: 'low' }),
          makeIssue({ key: 'TKT-3', type: 'story', priority: 'high' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-3');
      await choose('Тип', 'Bug');
      await choose('Приоритет', 'Высокий');
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1']));
    });

    it('combines the type with the search text', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1', type: 'bug', title: 'Падает вход' }),
          makeIssue({ key: 'TKT-2', type: 'bug', title: 'Падает экспорт' }),
          makeIssue({ key: 'TKT-3', type: 'story', title: 'Вход через GitHub' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-3');
      await choose('Тип', 'Bug');
      await userEvent.type(
        screen.getByRole('searchbox', { name: 'Поиск по названию и ключу' }),
        'вход',
      );
      expect(listedKeys()).toEqual(['TKT-1']);
    });

    it('shows only the ready issues while «Готово к спринту» is on', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1', ready: true }),
          makeIssue({ key: 'TKT-2' }),
          makeIssue({ key: 'TKT-3', type: 'epic' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-3');
      const toggle = screen.getByRole('button', { name: 'Готово к спринту' });
      await userEvent.click(toggle);
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1']));
      await userEvent.click(toggle);
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1', 'TKT-2', 'TKT-3']));
    });

    it('counts the visible issues and the points in the header and returns the totals on reset', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ type: 'bug', storyPoints: 3 }),
          makeIssue({ type: 'bug', storyPoints: 5 }),
          makeIssue({ type: 'story', storyPoints: 1 }),
          makeIssue({ type: 'story', storyPoints: 5 }),
          makeIssue({ type: 'story', storyPoints: 8 }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      expect(await screen.findByText('5 задач · 22 SP')).toBeInTheDocument();
      await choose('Тип', 'Bug');
      expect(await screen.findByText('2 из 5 задач · 8 SP')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));
      expect(await screen.findByText('5 задач · 22 SP')).toBeInTheDocument();
    });

    it('says that no issue fits and offers the reset', async () => {
      signedIn();
      server.use(backlogIs([makeIssue({ key: 'TKT-1', type: 'story' })]));
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      await choose('Тип', 'Bug');
      expect(await screen.findByText('Нет задач по выбранным фильтрам')).toBeInTheDocument();
      expect(screen.queryByText(/Бэклог пуст/)).not.toBeInTheDocument();
      const reset = screen.getAllByRole('button', { name: 'Сбросить фильтры' });
      expect(reset).toHaveLength(2);
      await userEvent.click(reset[1]!);
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1']));
    });

    it('clears the type, the toggle and the search with one button', async () => {
      signedIn();
      server.use(backlogIs([makeIssue({ key: 'TKT-1', type: 'bug', ready: true, title: 'Вход' })]));
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
      expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
      await choose('Тип', 'Bug');
      await userEvent.click(screen.getByRole('button', { name: 'Готово к спринту' }));
      await userEvent.type(screen.getByRole('searchbox'), 'вход');
      await userEvent.click(await screen.findByRole('button', { name: 'Сбросить фильтры' }));
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Тип' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Готово к спринту' })).toHaveAttribute(
          'aria-pressed',
          'false',
        );
        expect(screen.getByRole('searchbox')).toHaveValue('');
        expect(screen.queryByRole('button', { name: 'Сбросить фильтры' })).not.toBeInTheDocument();
      });
    });

    it('lets a Viewer filter the backlog', async () => {
      signedIn(VIEWER);
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1', type: 'bug' }),
          makeIssue({ key: 'TKT-2', type: 'story' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-2');
      await choose('Тип', 'Bug');
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1']));
    });

    it('offers the epics, the assignees without Viewers and the labels of the project', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1', type: 'epic', title: 'Онбординг' }),
          makeIssue({ key: 'TKT-2', type: 'epic', title: 'Отчёты' }),
          makeIssue({ key: 'TKT-3', type: 'story', title: 'Не эпик' }),
        ]),
        projectMembersAre([
          makeProjectMember({ name: 'Анна', role: 'lead' }),
          makeProjectMember({ name: 'Вера', role: 'member' }),
          makeProjectMember({ name: 'Борис', role: 'viewer' }),
        ]),
        labelsAre([makeLabel({ name: 'backend' }), makeLabel({ name: 'api' })]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-3');

      const optionsOf = async (filter: string) => {
        await userEvent.click(
          await screen.findByRole('button', { name: new RegExp(`^${filter}`) }),
        );
        const names = (await screen.findAllByRole('option')).map((option) => option.textContent);
        await userEvent.keyboard('{Escape}');
        return names;
      };

      expect(await optionsOf('Эпик')).toEqual(['Без эпика', 'TKT-1 Онбординг', 'TKT-2 Отчёты']);
      // A member option starts with the initial of the avatar.
      expect(await optionsOf('Исполнитель')).toEqual(['Без исполнителя', 'ААнна', 'ВВера']);
      expect(await optionsOf('Метка')).toEqual(['backend', 'api']);
    });

    it('hides a created issue that does not fit and counts it in the total', async () => {
      signedIn();
      const issues = [
        makeIssue({ key: 'TKT-1', type: 'bug', storyPoints: 5 }),
        makeIssue({ key: 'TKT-2', type: 'story' }),
        makeIssue({ key: 'TKT-3', type: 'task' }),
      ];
      server.use(
        backlogIs(issues),
        issueIsCreated((request) => {
          issues.push(makeIssue({ ...request, storyPoints: null, key: 'TKT-4' }));
        }, issues.length),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-3');
      await choose('Тип', 'Bug');
      expect(screen.getByText('1 из 3 задач · 5 SP')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Создать задачу' }));
      await userEvent.type(
        await screen.findByRole('textbox', { name: 'Новая задача' }),
        '/story Онбординг{Enter}',
      );
      expect(await screen.findByText('1 из 4 задач · 5 SP')).toBeInTheDocument();
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1']));
    });
  });

  describe('moving issues in a filtered list', () => {
    /** The issues follow the moves like the server list: a move puts the issue after its anchor in the whole backlog. */
    function filteredBacklog(
      issues: ReturnType<typeof makeIssue>[],
      access: ProjectAccess = LEAD_ACCESS,
    ) {
      signedIn(access);
      const moves: { issueId: string; afterIssueId: string | null }[] = [];
      server.use(
        backlogIs(issues),
        issueIsMoved((issueId, request) => {
          moves.push({ issueId, afterIssueId: request.afterIssueId });
          issues.splice(0, issues.length, ...moveIssue(issues, issueId, request.afterIssueId));
        }),
      );
      return moves;
    }

    async function focusVisibleRow(key: string) {
      renderWithProviders('/o/acme/p/TKT/backlog?type=bug');
      await screen.findByText(key);
      for (let step = 0; step < 50; step += 1) {
        await userEvent.tab();
        if (document.activeElement?.closest('ol')) break;
      }
      while (!document.activeElement?.textContent?.includes(key)) {
        await userEvent.keyboard('{ArrowDown}');
      }
    }

    const resetFilters = () =>
      userEvent.click(screen.getByRole('button', { name: 'Сбросить фильтры' }));

    it('puts the issue after the visible row above it and keeps the hidden issue in place', async () => {
      const issues = [
        makeIssue({ key: 'TKT-1', type: 'bug' }),
        makeIssue({ key: 'TKT-2', type: 'story' }),
        makeIssue({ key: 'TKT-3', type: 'bug' }),
        makeIssue({ key: 'TKT-4', type: 'bug' }),
      ];
      const [first] = issues;
      const moves = filteredBacklog(issues);
      await focusVisibleRow('TKT-4');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1', 'TKT-4', 'TKT-3']));
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]).toEqual({
        issueId: issues.find(({ key }) => key === 'TKT-4')!.id,
        afterIssueId: first!.id,
      });
      await resetFilters();
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-1', 'TKT-4', 'TKT-2', 'TKT-3']));
    });

    it('sends a null anchor when the issue becomes the first visible row', async () => {
      const issues = [
        makeIssue({ key: 'TKT-1', type: 'story' }),
        makeIssue({ key: 'TKT-2', type: 'bug' }),
        makeIssue({ key: 'TKT-3', type: 'bug' }),
      ];
      const moves = filteredBacklog(issues);
      await focusVisibleRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]!.afterIssueId).toBeNull();
      await resetFilters();
      await waitFor(() => expect(listedKeys()).toEqual(['TKT-3', 'TKT-1', 'TKT-2']));
    });

    it('announces the position among the visible rows', async () => {
      filteredBacklog([
        makeIssue({ key: 'TKT-1', type: 'bug' }),
        makeIssue({ key: 'TKT-2', type: 'story' }),
        makeIssue({ key: 'TKT-3', type: 'bug' }),
        makeIssue({ key: 'TKT-4', type: 'task' }),
        makeIssue({ key: 'TKT-5', type: 'bug' }),
      ]);
      await focusVisibleRow('TKT-5');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      expect(
        await screen.findByText('Задача TKT-5 перемещена на позицию 2 из 3'),
      ).toBeInTheDocument();
    });

    it('sends no request for a Viewer', async () => {
      const moves = filteredBacklog(
        [makeIssue({ key: 'TKT-1', type: 'bug' }), makeIssue({ key: 'TKT-2', type: 'bug' })],
        VIEWER,
      );
      await focusVisibleRow('TKT-2');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(listedKeys()).toEqual(['TKT-1', 'TKT-2']);
      expect(moves).toEqual([]);
    });
  });

  describe('quick creation', () => {
    /** A backlog that grows with every created issue, like the server one. */
    function growingBacklog(issues: IssueSummary[], requests: CreateIssueRequest[] = []) {
      server.use(
        backlogIs(issues),
        issueIsCreated((request) => {
          requests.push(request);
          issues.push(
            makeIssue({
              ...request,
              storyPoints: request.storyPoints ?? null,
              key: `TKT-${issues.length + 1}`,
            }),
          );
        }, issues.length),
      );
    }

    async function openField() {
      await userEvent.click(await screen.findByRole('button', { name: 'Создать задачу' }));
      return screen.findByRole('textbox', { name: 'Новая задача' });
    }

    it('adds the issue under the existing ones and keeps the empty field focused', async () => {
      signedIn();
      growingBacklog([makeIssue({ key: 'TKT-1', title: 'Первая' })]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      await userEvent.type(field, 'Настроить CI{Enter}');
      const rows = await within(await screen.findByRole('list', { name: 'Бэклог' })).findAllByRole(
        'listitem',
      );
      await waitFor(() => expect(rows).toHaveLength(2));
      expect(rows[1]).toHaveTextContent('Task TKT-2 Настроить CI');
      expect(field).toHaveValue('');
      expect(field).toHaveFocus();
    });

    it('creates several issues in the order of typing', async () => {
      signedIn();
      growingBacklog([makeIssue({ key: 'TKT-1' })]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      await userEvent.type(field, 'Первая{Enter}Вторая{Enter}');
      await screen.findByText('Вторая');
      const rows = within(screen.getByRole('list', { name: 'Бэклог' })).getAllByRole('listitem');
      expect(rows[1]).toHaveTextContent('Первая');
      expect(rows[2]).toHaveTextContent('Вторая');
    });

    it('sends the type, the estimate and the title of the prefixes', async () => {
      signedIn();
      const requests: CreateIssueRequest[] = [];
      growingBacklog([makeIssue()], requests);
      renderWithProviders('/o/acme/p/TKT/backlog');
      await userEvent.type(await openField(), '/bug #5 Падает вход{Enter}');
      await screen.findByText('Падает вход');
      expect(requests).toEqual([{ type: 'bug', title: 'Падает вход', storyPoints: 5 }]);
    });

    it('closes the field on Esc without a request', async () => {
      signedIn();
      const requests: CreateIssueRequest[] = [];
      growingBacklog([makeIssue()], requests);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      await userEvent.type(field, 'Черновик{Escape}');
      expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
      expect(requests).toEqual([]);
    });

    it('updates the totals after creation', async () => {
      signedIn();
      growingBacklog([
        makeIssue({ storyPoints: 3 }),
        makeIssue({ storyPoints: 5 }),
        makeIssue(),
        makeIssue({ type: 'epic' }),
      ]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      expect(await screen.findByText('4 задачи · 8 SP')).toBeInTheDocument();
      await userEvent.type(await openField(), '#2 Обновить README{Enter}');
      expect(await screen.findByText('5 задач · 10 SP')).toBeInTheDocument();
    });

    it.each([
      ['#4 Настроить CI', 'Оценка может быть 1, 2, 3, 5, 8, 13 или 21'],
      ['/epic #5 Онбординг', 'Эпику нельзя поставить оценку'],
    ])('shows «%s» as an error under the field without a request', async (text, message) => {
      signedIn();
      const requests: CreateIssueRequest[] = [];
      growingBacklog([makeIssue()], requests);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      await userEvent.type(field, `${text}{Enter}`);
      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(field).toHaveAttribute('aria-invalid', 'true');
      expect(field).toHaveAccessibleDescription(expect.stringContaining(message));
      expect(field).toHaveValue(text);
      expect(requests).toEqual([]);
    });

    it('shows the hint about the prefixes while the field is open', async () => {
      signedIn();
      server.use(backlogIs([makeIssue()]));
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      expect(field).toHaveAccessibleDescription(expect.stringContaining('/bug'));
    });

    it('tells about a server error and returns the text to the field', async () => {
      signedIn();
      server.use(backlogIs([makeIssue({ key: 'TKT-1' })]), issueCreationFails(500));
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      await userEvent.type(field, 'Настроить CI{Enter}');
      expect(await screen.findByText('Не удалось создать задачу')).toBeInTheDocument();
      await waitFor(() => expect(field).toHaveValue('Настроить CI'));
      expect(screen.queryByText('Настроить CI', { selector: 'li *' })).not.toBeInTheDocument();
    });
    /** The first title fails after a delay, so it settles after the next submission. */
    function slowFailureFor(title: string, issues: IssueSummary[]) {
      server.use(
        backlogIs(issues),
        http.post('*/api/organizations/:orgId/projects/:key/issues', async ({ request }) => {
          const body = (await request.json()) as CreateIssueRequest;
          if (body.title === title) {
            await delay(100);
            return HttpResponse.json(
              { statusCode: 500, error: 'Error', message: 'Failed' },
              { status: 500 },
            );
          }
          issues.push(makeIssue({ key: `TKT-${issues.length + 1}`, title: body.title }));
          return HttpResponse.json(issues.at(-1), { status: 201 });
        }),
      );
    }

    it('reports a failed issue even when the next one was submitted before it settled', async () => {
      signedIn();
      slowFailureFor('А', [makeIssue({ key: 'TKT-1', title: 'Первая' })]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      const field = await openField();
      await userEvent.type(field, 'А{Enter}Б{Enter}');
      expect(await screen.findByText('Не удалось создать задачу')).toBeInTheDocument();
      await waitFor(() => expect(field).toHaveValue('А'));
      expect(await screen.findByText('Б')).toBeInTheDocument();
      expect(screen.queryByText('А', { selector: 'li *' })).not.toBeInTheDocument();
    });

    it('reports a failed issue even when the field was closed with Esc meanwhile', async () => {
      signedIn();
      slowFailureFor('А', [makeIssue({ key: 'TKT-1', title: 'Первая' })]);
      renderWithProviders('/o/acme/p/TKT/backlog');
      await userEvent.type(await openField(), 'А{Enter}{Escape}');
      expect(await screen.findByText('Не удалось создать задачу')).toBeInTheDocument();
    });
  });

  describe('hotkey N', () => {
    async function loaded(access: ProjectAccess = LEAD_ACCESS) {
      signedIn(access);
      server.use(backlogIs([makeIssue({ key: 'TKT-1', title: 'Первая' })]));
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('Первая');
    }

    it('opens an empty focused field on N', async () => {
      await loaded();
      await userEvent.keyboard('n');
      const field = await screen.findByRole('textbox', { name: 'Новая задача' });
      expect(field).toHaveValue('');
      expect(field).toHaveFocus();
    });

    it('focuses the open field again on N', async () => {
      await loaded();
      await userEvent.keyboard('n');
      const field = await screen.findByRole('textbox', { name: 'Новая задача' });
      await userEvent.click(document.body);
      expect(field).not.toHaveFocus();
      await userEvent.keyboard('n');
      expect(field).toHaveFocus();
    });

    it('does not lose the letter in the text field', async () => {
      await loaded();
      await userEvent.keyboard('n');
      const field = await screen.findByRole('textbox', { name: 'Новая задача' });
      await userEvent.type(field, 'Новый онбординг');
      expect(field).toHaveValue('Новый онбординг');
    });

    it.each(['{Control>}n{/Control}', '{Meta>}n{/Meta}'])('ignores %s', async (keys) => {
      await loaded();
      await userEvent.keyboard(keys);
      expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
    });

    it('ignores N while a dialog is open', async () => {
      await loaded();
      const dialog = document.body.appendChild(document.createElement('div'));
      dialog.setAttribute('role', 'dialog');
      await userEvent.keyboard('n');
      expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
      dialog.remove();
    });

    it('does nothing for a Viewer', async () => {
      await loaded(VIEWER);
      await userEvent.keyboard('n');
      expect(screen.queryByRole('textbox', { name: 'Новая задача' })).not.toBeInTheDocument();
    });
  });

  describe('keyboard navigation', () => {
    const rowOf = (key: string) =>
      within(screen.getByRole('list', { name: 'Бэклог' }))
        .getAllByRole('listitem')
        .find((row) => row.textContent?.includes(key))!;

    /** Tabs through the page chrome until the focus lands in the list. */
    async function tabIntoList() {
      for (let step = 0; step < 50; step += 1) {
        await userEvent.tab();
        if (document.activeElement?.closest('ol')) return;
      }
    }

    async function loadedViewer() {
      signedIn(VIEWER);
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1' }),
          makeIssue({ key: 'TKT-2' }),
          makeIssue({ key: 'TKT-3' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
    }

    it('enters the list on the first row with Tab', async () => {
      await loadedViewer();
      await tabIntoList();
      expect(rowOf('TKT-1')).toHaveFocus();
    });

    it('moves the focus with the arrows', async () => {
      await loadedViewer();
      await tabIntoList();
      await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}');
      expect(rowOf('TKT-2')).toHaveFocus();
    });

    it('keeps the focus on the last row at the edge', async () => {
      await loadedViewer();
      await tabIntoList();
      await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
      expect(rowOf('TKT-3')).toHaveFocus();
    });

    it('returns to the row that was focused last', async () => {
      await loadedViewer();
      await tabIntoList();
      await userEvent.keyboard('{ArrowDown}');
      await userEvent.tab();
      expect(rowOf('TKT-2')).not.toHaveFocus();
      await userEvent.tab({ shift: true });
      expect(rowOf('TKT-2')).toHaveFocus();
    });
  });

  describe('moving issues with Alt+arrows', () => {
    const MEMBER: ProjectAccess = {
      role: 'member',
      scrumRole: null,
      permissions: ['view', 'rank_backlog'],
    };

    interface Moved {
      issueId: string;
      request: MoveIssueRequest;
    }

    /** A backlog of three issues that follows the moves, like the server one. */
    function movableBacklog(access: ProjectAccess = LEAD_ACCESS) {
      signedIn(access);
      const issues = [
        makeIssue({ key: 'TKT-1' }),
        makeIssue({ key: 'TKT-2' }),
        makeIssue({ key: 'TKT-3' }),
      ];
      const moves: Moved[] = [];
      server.use(
        backlogIs(issues),
        issueIsMoved((issueId, request) => {
          moves.push({ issueId, request });
          issues.splice(0, issues.length, ...moveIssue(issues, issueId, request.afterIssueId));
        }),
      );
      return { issues, moves };
    }

    const order = () =>
      within(screen.getByRole('list', { name: 'Бэклог' }))
        .getAllByRole('listitem')
        .map((row) => /TKT-\d/.exec(row.textContent ?? '')?.[0]);

    async function focusRow(key: string) {
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText(key);
      for (let step = 0; step < 50; step += 1) {
        await userEvent.tab();
        if (document.activeElement?.closest('ol')) break;
      }
      while (!document.activeElement?.textContent?.includes(key)) {
        await userEvent.keyboard('{ArrowDown}');
      }
    }

    it('moves the issue up, keeps the focus and sends the issue after the new predecessor', async () => {
      const { issues, moves } = movableBacklog();
      await focusRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(order()).toEqual(['TKT-1', 'TKT-3', 'TKT-2']));
      expect(document.activeElement).toHaveTextContent('TKT-3');
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]).toEqual({
        issueId: issues[1]!.id,
        request: { sprintId: null, afterIssueId: issues[0]!.id },
      });
    });

    it('sends a null anchor when the issue goes to the first place', async () => {
      const { issues, moves } = movableBacklog();
      await focusRow('TKT-2');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(order()).toEqual(['TKT-2', 'TKT-1', 'TKT-3']));
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]).toEqual({
        issueId: issues[0]!.id,
        request: { sprintId: null, afterIssueId: null },
      });
    });

    it('moves the issue down and keeps the focus on it', async () => {
      const { issues, moves } = movableBacklog();
      await focusRow('TKT-1');
      await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
      await waitFor(() => expect(order()).toEqual(['TKT-2', 'TKT-1', 'TKT-3']));
      expect(document.activeElement).toHaveTextContent('TKT-1');
      await waitFor(() => expect(moves).toHaveLength(1));
      expect(moves[0]!.request).toEqual({ sprintId: null, afterIssueId: issues[0]!.id });
    });

    it('sends two requests in the order of two presses', async () => {
      const { issues, moves } = movableBacklog();
      await focusRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{ArrowUp}{/Alt}');
      await waitFor(() => expect(moves).toHaveLength(2));
      expect(moves.map(({ request }) => request.afterIssueId)).toEqual([
        issues.find(({ key }) => key === 'TKT-1')!.id,
        null,
      ]);
      await waitFor(() => expect(order()).toEqual(['TKT-3', 'TKT-1', 'TKT-2']));
    });

    it('applies two presses that arrive before the page re-renders', async () => {
      const { issues, moves } = movableBacklog();
      await focusRow('TKT-3');
      const row = document.activeElement!;
      // No await between the presses, so the second one sees the page of the first.
      fireEvent.keyDown(row, { key: 'ArrowUp', altKey: true });
      fireEvent.keyDown(row, { key: 'ArrowUp', altKey: true });
      await waitFor(() => expect(moves).toHaveLength(2));
      expect(moves.map(({ request }) => request.afterIssueId)).toEqual([
        issues.find(({ key }) => key === 'TKT-1')!.id,
        null,
      ]);
      await waitFor(() => expect(order()).toEqual(['TKT-3', 'TKT-1', 'TKT-2']));
    });

    it('sends nothing at the edges', async () => {
      const { moves } = movableBacklog();
      await focusRow('TKT-1');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await userEvent.keyboard('{ArrowDown}{ArrowDown}');
      await userEvent.keyboard('{Alt>}{ArrowDown}{/Alt}');
      expect(order()).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
      expect(moves).toEqual([]);
    });

    it('announces the new position', async () => {
      movableBacklog();
      await focusRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      expect(await screen.findByText('Задача TKT-3 перемещена на позицию 2 из 3')).toBeVisible();
    });

    it('shows the new order before the server answers', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1' }),
          makeIssue({ key: 'TKT-2' }),
          makeIssue({ key: 'TKT-3' }),
        ]),
        http.put(
          '*/api/organizations/:orgId/projects/:key/issues/:issueId/backlog-position',
          () => new Promise(() => {}),
        ),
      );
      await focusRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(order()).toEqual(['TKT-1', 'TKT-3', 'TKT-2']));
    });

    it('restores the order and tells about the error when the server fails', async () => {
      signedIn();
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1' }),
          makeIssue({ key: 'TKT-2' }),
          makeIssue({ key: 'TKT-3' }),
        ]),
        issueMoveFails(500),
      );
      await focusRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      expect(await screen.findByText('Не удалось изменить порядок')).toBeInTheDocument();
      await waitFor(() => expect(order()).toEqual(['TKT-1', 'TKT-2', 'TKT-3']));
    });

    it('does nothing for a Viewer', async () => {
      const { moves } = movableBacklog(VIEWER);
      await focusRow('TKT-2');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      expect(order()).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
      expect(document.activeElement).toHaveTextContent('TKT-2');
      expect(moves).toEqual([]);
    });

    it('moves for a Member with rank_backlog', async () => {
      movableBacklog(MEMBER);
      await focusRow('TKT-3');
      await userEvent.keyboard('{Alt>}{ArrowUp}{/Alt}');
      await waitFor(() => expect(order()).toEqual(['TKT-1', 'TKT-3', 'TKT-2']));
    });
  });

  describe('drag handles', () => {
    const MEMBER: ProjectAccess = {
      role: 'member',
      scrumRole: null,
      permissions: ['view', 'rank_backlog'],
    };
    const rowKeys = () =>
      within(screen.getByRole('list', { name: 'Бэклог' }))
        .getAllByRole('listitem')
        .map((row) => /TKT-\d/.exec(row.textContent ?? '')?.[0]);

    async function loaded(access: ProjectAccess) {
      signedIn(access);
      server.use(
        backlogIs([
          makeIssue({ key: 'TKT-1' }),
          makeIssue({ key: 'TKT-2' }),
          makeIssue({ key: 'TKT-3' }),
        ]),
      );
      renderWithProviders('/o/acme/p/TKT/backlog');
      await screen.findByText('TKT-1');
    }

    it.each([
      ['Lead', LEAD_ACCESS],
      ['Member', MEMBER],
    ])('gives every row a handle for a %s', async (_role, access) => {
      await loaded(access);
      for (const key of ['TKT-1', 'TKT-2', 'TKT-3']) {
        expect(screen.getByRole('button', { name: `Переместить ${key}` })).toBeInTheDocument();
      }
    });

    describe('while an issue is lifted with the keyboard', () => {
      // Every `li` in the DOM, also the ones hidden from assistive technology.
      const allRows = () => document.querySelectorAll('li');
      const rowOf = (key: string) =>
        screen.getAllByRole('listitem').find((row) => row.textContent?.includes(key))!;

      async function lift(key: string) {
        await loaded(MEMBER);
        screen.getByRole('button', { name: `Переместить ${key}` }).focus();
        await userEvent.keyboard(' ');
        await waitFor(() => expect(allRows()).toHaveLength(4));
      }

      it('hides the lifted copy from assistive technology and keeps one tab stop', async () => {
        await lift('TKT-2');
        expect(screen.getAllByRole('listitem')).toHaveLength(3);
        expect(document.querySelectorAll('li[tabindex="0"]')).toHaveLength(1);
        const copy = [...allRows()].find((row) => !row.closest('ol')?.hasAttribute('aria-label'))!;
        expect(copy).toHaveAttribute('aria-hidden', 'true');
        expect(copy).not.toHaveAttribute('tabindex');
        // Ends the drag, so its document listeners do not leak into the next test.
        await userEvent.keyboard('{Escape}');
      });

      it('keeps the arrows working onto the lifted issue after Esc', async () => {
        await lift('TKT-2');
        await userEvent.keyboard('{Escape}');
        await waitFor(() => expect(allRows()).toHaveLength(3));
        rowOf('TKT-1').focus();
        await userEvent.keyboard('{ArrowDown}');
        expect(rowOf('TKT-2')).toHaveFocus();
        await userEvent.keyboard('{ArrowDown}{ArrowUp}');
        expect(rowOf('TKT-2')).toHaveFocus();
      });

      it('keeps the arrows working onto the issue after a drop', async () => {
        server.use(issueIsMoved(() => {}));
        await lift('TKT-2');
        await userEvent.keyboard('{ArrowDown}');
        await userEvent.keyboard(' ');
        await waitFor(() => expect(allRows()).toHaveLength(3));
        rowOf('TKT-1').focus();
        await userEvent.keyboard('{ArrowDown}');
        expect(rowOf('TKT-2')).toHaveFocus();
      });
    });

    it('shows a Viewer the same order without handles', async () => {
      await loaded(VIEWER);
      expect(rowKeys()).toEqual(['TKT-1', 'TKT-2', 'TKT-3']);
      expect(screen.queryByRole('button', { name: /Переместить/ })).not.toBeInTheDocument();
    });
  });
});
