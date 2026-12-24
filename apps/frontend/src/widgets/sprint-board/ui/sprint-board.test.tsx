import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { boardQuery } from '@/entities/issue';
import { i18n } from '@/shared/i18n';
import {
  backlogIs,
  boardIs,
  issueIsMovedOnBoard,
  issueMoveOnBoardFails,
  labelsAre,
  makeBoardIssue,
  makeSprint,
} from '@/test/issues';
import { projectMembersAre } from '@/test/projects';
import { server } from '@/test/server';
import { makeUser, meAs } from '@/test/users';
import { SprintBoard } from './sprint-board';

vi.mock('sonner', () => ({ toast: { error: vi.fn<(message: string) => void>() } }));

const ORG = '11111111-1111-4111-8111-111111111111';

function LiveBoard({ canMove = true, timeZone = 'Europe/Moscow' }) {
  const { data } = useQuery(boardQuery(ORG, 'TKT'));
  if (!data) return null;
  return (
    <SprintBoard
      organizationId={ORG}
      projectKey="TKT"
      board={data}
      timeZone={timeZone}
      canMove={canMove}
      canManageSprints={false}
      onOpenIssue={() => undefined}
    />
  );
}

const COLUMN_WIDTH = 300;

/** jsdom has no layout, so every column gets a rect by its place among the columns. */
function layOutColumns() {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const section = this.closest('section') ?? this.querySelector('section');
    if (!section) return original.call(this);
    const index = Array.from(document.querySelectorAll('section')).indexOf(section);
    return DOMRect.fromRect({ x: index * COLUMN_WIDTH, y: 0, width: COLUMN_WIDTH, height: 600 });
  };
  return () => {
    Element.prototype.getBoundingClientRect = original;
  };
}

/** Drags a card with the mouse to the column with the given index. */
async function drag(user: ReturnType<typeof userEvent.setup>, card: HTMLElement, column: number) {
  const target = screen.getAllByRole('region')[column]!;
  const x = column * COLUMN_WIDTH + 100;
  await user.pointer([
    { keys: '[MouseLeft>]', target: card, coords: { clientX: 100, clientY: 50 } },
    { coords: { clientX: 110, clientY: 50 } },
    { target, coords: { clientX: x, clientY: 60 } },
    { target, coords: { clientX: x, clientY: 60 } },
    { keys: '[/MouseLeft]', target },
  ]);
}

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderSprintBoard({
  search = '',
  ...props
}: { canMove?: boolean; timeZone?: string; search?: string } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[`/p/TKT/board${search}`]}>
        <Where />
        <Routes>
          <Route path="p/:key">
            <Route path="board" element={<LiveBoard {...props} />} />
            <Route path="backlog" element={<p>Backlog page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function keysIn(column: string) {
  return within(screen.getByRole('region', { name: new RegExp(`^${column}`) }))
    .queryAllByRole('button')
    .map((card) => /TKT-\d+/.exec(card.textContent ?? '')?.[0]);
}

describe('SprintBoard', () => {
  // The board loads the values of its filters.
  beforeEach(() =>
    server.use(meAs(makeUser()), backlogIs([]), projectMembersAre([]), labelsAre([])),
  );
  afterEach(() => vi.useRealTimers());

  it('shows the sprint header and the columns in order', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T09:00:00Z') });
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({
          sprint: makeSprint({
            name: 'Спринт 1',
            goal: 'Запустить онбординг',
            status: 'active',
          }),
          issues: [
            makeBoardIssue({ key: 'TKT-1', status: 'todo' }),
            makeBoardIssue({ key: 'TKT-2', status: 'in_progress' }),
          ],
        }),
      ),
    );
    renderSprintBoard();
    expect(await screen.findByRole('heading', { name: 'Спринт 1' })).toBeInTheDocument();
    expect(screen.getByText('Запустить онбординг')).toBeInTheDocument();
    expect(screen.getByText('Осталось 6 дн.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'To Do 1',
      'In Progress 1',
      'Review 0',
      'Done 0',
    ]);
  });

  it('counts the days in the time zone of the organization', async () => {
    // It is already 11 January in Moscow, while in UTC it is still the 10th.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T21:30:00Z') });
    server.use(boardIs([]));
    renderSprintBoard();
    expect(await screen.findByText('Осталось 6 дн.')).toBeInTheDocument();
  });

  it('says "last day" on the end date and "overdue" after it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-17T09:00:00Z') });
    server.use(boardIs([]));
    const { unmount } = renderSprintBoard();
    expect(await screen.findByText('Последний день')).toBeInTheDocument();
    unmount();
    vi.setSystemTime(new Date('2027-01-19T09:00:00Z'));
    renderSprintBoard();
    expect(await screen.findByText('Срок вышел 2 дн. назад')).toBeInTheDocument();
  });

  it.each([
    ['2027-01-16', '1 day left'],
    ['2027-01-11', '6 days left'],
    ['2027-01-18', 'Overdue by 1 day'],
    ['2027-01-19', 'Overdue by 2 days'],
  ])('counts the days in English on %s: %s', async (today, text) => {
    await i18n.changeLanguage('en');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T09:00:00Z`) });
    server.use(boardIs([]));
    renderSprintBoard();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('puts the issues into the column of their status in the order of the sprint', async () => {
    server.use(
      boardIs([
        makeBoardIssue({ key: 'TKT-3', status: 'todo' }),
        makeBoardIssue({ key: 'TKT-1', status: 'review' }),
        makeBoardIssue({ key: 'TKT-7', status: 'backlog' }),
        makeBoardIssue({ key: 'TKT-2', status: 'done' }),
        makeBoardIssue({ key: 'TKT-4', status: 'todo' }),
      ]),
    );
    renderSprintBoard();
    await screen.findByRole('region', { name: /^To Do/ });
    expect(keysIn('To Do')).toEqual(['TKT-3', 'TKT-7', 'TKT-4']);
    expect(keysIn('Review')).toEqual(['TKT-1']);
    expect(keysIn('Done')).toEqual(['TKT-2']);
  });

  it('shows the empty state with a link to the backlog and no columns', async () => {
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: null, issues: [] }),
      ),
    );
    renderSprintBoard();
    expect(await screen.findByText('Нет активного спринта')).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Спланировать' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/p/TKT/backlog');
  });

  describe('moving cards', () => {
    let restoreRects = () => undefined as void;
    beforeEach(() => {
      restoreRects = layOutColumns();
    });
    afterEach(() => restoreRects());

    it('shows the card in the new column at once after a drag with the mouse', async () => {
      const requests: unknown[] = [];
      const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/board', () =>
          HttpResponse.json({ sprint: makeSprint({ status: 'active' }), issues }),
        ),
        issueIsMovedOnBoard((ref, body) => {
          requests.push([ref, body]);
          issues[0] = { ...issues[0]!, status: body.status };
        }),
      );
      const user = userEvent.setup();
      renderSprintBoard();
      await drag(user, await screen.findByRole('button', { name: /Форма входа/ }), 1);
      await waitFor(() => expect(keysIn('In Progress')).toEqual(['TKT-1']));
      expect(keysIn('To Do')).toEqual([]);
      await waitFor(() => expect(requests).toEqual([['TKT-1', { status: 'in_progress' }]]));
    });

    it('returns the card to its column and says so when the server fails', async () => {
      server.use(
        boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]),
        issueMoveOnBoardFails(500),
      );
      const user = userEvent.setup();
      renderSprintBoard();
      await drag(user, await screen.findByRole('button', { name: /Форма входа/ }), 3);
      await waitFor(() =>
        expect(toast.error).toHaveBeenCalledWith('Не удалось переместить задачу'),
      );
      await waitFor(() => expect(keysIn('To Do')).toEqual(['TKT-1']));
      expect(keysIn('Done')).toEqual([]);
    });

    it('moves the focused card one column to the right by Shift+ArrowRight', async () => {
      const requests: unknown[] = [];
      const issues = [
        makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'in_progress' }),
      ];
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/board', () =>
          HttpResponse.json({ sprint: makeSprint({ status: 'active' }), issues }),
        ),
        issueIsMovedOnBoard((ref, body) => {
          requests.push([ref, body]);
          issues[0] = { ...issues[0]!, status: body.status };
        }),
      );
      const user = userEvent.setup();
      renderSprintBoard();
      (await screen.findByRole('button', { name: /Форма входа/ })).focus();
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      await waitFor(() => expect(keysIn('Review')).toEqual(['TKT-1']));
      await waitFor(() => expect(requests).toEqual([['TKT-1', { status: 'review' }]]));
      expect(screen.getAllByRole('status').map((live) => live.textContent)).toContain(
        'TKT-1 перемещена в Review',
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /Форма входа/ })).toHaveFocus(),
      );
    });

    /** Answers the move with `500` only when the test says so. */
    function moveFailsLater() {
      let fail = () => {};
      server.use(
        http.put(
          '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
          async () => {
            await new Promise<void>((resolve) => (fail = resolve));
            return HttpResponse.json(
              { statusCode: 500, error: 'Error', message: 'Failed' },
              { status: 500 },
            );
          },
        ),
      );
      return () => fail();
    }

    const cardIn = (column: string, title: RegExp) =>
      within(screen.getByRole('region', { name: new RegExp(`^${column}`) })).getByRole('button', {
        name: title,
      });

    it('keeps the focus on the card that returns after a refused key move', async () => {
      server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]));
      const fail = moveFailsLater();
      const user = userEvent.setup();
      renderSprintBoard();
      (await screen.findByRole('button', { name: /Форма входа/ })).focus();
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      await waitFor(() => expect(cardIn('In Progress', /Форма входа/)).toHaveFocus());

      fail();

      await waitFor(() => expect(cardIn('To Do', /Форма входа/)).toHaveFocus());
    });

    it('leaves the focus where the user has put it when a refused card returns', async () => {
      server.use(
        boardIs([
          makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' }),
          makeBoardIssue({ key: 'TKT-2', title: 'Отчёт', status: 'todo' }),
        ]),
      );
      const fail = moveFailsLater();
      const user = userEvent.setup();
      renderSprintBoard();
      (await screen.findByRole('button', { name: /Форма входа/ })).focus();
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      await waitFor(() => expect(cardIn('In Progress', /Форма входа/)).toHaveFocus());
      cardIn('To Do', /Отчёт/).focus();

      fail();

      await waitFor(() => expect(cardIn('To Do', /Форма входа/)).toBeInTheDocument());
      expect(cardIn('To Do', /Отчёт/)).toHaveFocus();
    });

    it('does not move a card of a viewer by a drag or by Shift+ArrowRight', async () => {
      const requests: unknown[] = [];
      server.use(
        boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]),
        issueIsMovedOnBoard((ref, body) => requests.push([ref, body])),
      );
      const user = userEvent.setup();
      renderSprintBoard({ canMove: false });
      const card = await screen.findByRole('button', { name: /Форма входа/ });
      await drag(user, card, 1);
      card.focus();
      await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
      expect(requests).toEqual([]);
      expect(keysIn('To Do')).toEqual(['TKT-1']);
    });
  });

  it('shows the board and the cards to a viewer', async () => {
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })]));
    renderSprintBoard({ canMove: false });
    expect(await screen.findByText('Форма входа')).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(4);
  });

  describe('filtering', () => {
    const headings = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);

    async function chooseType(user: ReturnType<typeof userEvent.setup>, type: string) {
      await user.click(await screen.findByRole('button', { name: /^Тип/ }));
      await user.click(screen.getByRole('option', { name: new RegExp(type) }));
      await user.keyboard('{Escape}');
    }

    const reset = () => screen.queryByRole('button', { name: 'Сбросить фильтры' });

    it('shows the matching cards and the visible and total numbers of the columns', async () => {
      server.use(
        boardIs([
          makeBoardIssue({ key: 'TKT-2', type: 'bug', status: 'todo' }),
          makeBoardIssue({ key: 'TKT-3', type: 'story', status: 'todo' }),
          makeBoardIssue({ key: 'TKT-4', type: 'task', status: 'todo' }),
          makeBoardIssue({ key: 'TKT-5', type: 'story', status: 'review' }),
        ]),
      );
      const user = userEvent.setup();
      renderSprintBoard();
      await chooseType(user, 'Bug');
      expect(headings()).toEqual([
        'To Do 1 из 3',
        'In Progress 0 из 0',
        'Review 0 из 1',
        'Done 0 из 0',
      ]);
      expect(keysIn('To Do')).toEqual(['TKT-2']);
      expect(keysIn('Review')).toEqual([]);
      expect(screen.queryByText('Нет задач по выбранным фильтрам')).not.toBeInTheDocument();
    });

    it('shows the total numbers again after the reset', async () => {
      server.use(
        boardIs([
          makeBoardIssue({ key: 'TKT-2', type: 'bug' }),
          makeBoardIssue({ key: 'TKT-3', type: 'story' }),
          makeBoardIssue({ key: 'TKT-4', type: 'task' }),
        ]),
      );
      const user = userEvent.setup();
      renderSprintBoard({ search: '?type=bug' });
      await waitFor(() => expect(headings()[0]).toBe('To Do 1 из 3'));
      await user.click(reset()!);
      expect(headings()[0]).toBe('To Do 3');
      expect(keysIn('To Do')).toEqual(['TKT-2', 'TKT-3', 'TKT-4']);
      expect(reset()).not.toBeInTheDocument();
    });

    it('says that no issue matches and keeps the columns', async () => {
      server.use(boardIs([makeBoardIssue({ key: 'TKT-1', type: 'story' })]));
      const user = userEvent.setup();
      renderSprintBoard();
      await chooseType(user, 'Bug');
      expect(screen.getByText('Нет задач по выбранным фильтрам')).toBeInTheDocument();
      expect(screen.getAllByRole('region')).toHaveLength(4);
      expect(keysIn('To Do')).toEqual([]);
      expect(reset()).toBeInTheDocument();
    });

    it('has no filters without an active sprint', async () => {
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/board', () =>
          HttpResponse.json({ sprint: null, issues: [] }),
        ),
      );
      renderSprintBoard({ search: '?type=bug' });
      expect(await screen.findByText('Нет активного спринта')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^Тип/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('toolbar', { name: 'Исполнитель' })).not.toBeInTheDocument();
      expect(reset()).not.toBeInTheDocument();
    });

    describe('moving cards', () => {
      let restoreRects = () => undefined as void;
      beforeEach(() => {
        restoreRects = layOutColumns();
      });
      afterEach(() => restoreRects());

      /** Serves a board that applies the moves and records every request. */
      function serveMovableBoard(issues: ReturnType<typeof makeBoardIssue>[]) {
        const requests: unknown[] = [];
        server.use(
          http.get('*/api/organizations/:orgId/projects/:key/board', () =>
            HttpResponse.json({ sprint: makeSprint({ status: 'active' }), issues }),
          ),
          issueIsMovedOnBoard((ref, body) => {
            requests.push([ref, body]);
            const index = issues.findIndex((issue) => issue.key === ref);
            issues[index] = { ...issues[index]!, status: body.status };
          }),
        );
        return requests;
      }

      it('drags a card while others are hidden and keeps the order of the sprint', async () => {
        const requests = serveMovableBoard([
          makeBoardIssue({ key: 'TKT-2', type: 'bug', title: 'Падает вход', status: 'todo' }),
          makeBoardIssue({ key: 'TKT-3', type: 'story', status: 'todo' }),
          makeBoardIssue({ key: 'TKT-4', type: 'story', status: 'in_progress' }),
        ]);
        const user = userEvent.setup();
        renderSprintBoard({ search: '?type=bug' });
        await drag(user, await screen.findByRole('button', { name: /Падает вход/ }), 1);

        await waitFor(() => expect(keysIn('In Progress')).toEqual(['TKT-2']));
        expect(headings().slice(0, 2)).toEqual(['To Do 0 из 1', 'In Progress 1 из 2']);
        await waitFor(() => expect(requests).toEqual([['TKT-2', { status: 'in_progress' }]]));
        // dnd-kit swallows clicks for 50 ms after a drag.
        await new Promise((resolve) => setTimeout(resolve, 60));
        await user.click(reset()!);
        expect(keysIn('To Do')).toEqual(['TKT-3']);
        expect(keysIn('In Progress')).toEqual(['TKT-2', 'TKT-4']);
      });

      it('moves a card by Shift+ArrowRight while others are hidden and keeps the focus', async () => {
        const requests = serveMovableBoard([
          makeBoardIssue({
            key: 'TKT-2',
            type: 'bug',
            title: 'Падает вход',
            status: 'in_progress',
          }),
          makeBoardIssue({ key: 'TKT-3', type: 'story', status: 'in_progress' }),
        ]);
        const user = userEvent.setup();
        renderSprintBoard({ search: '?type=bug' });
        (await screen.findByRole('button', { name: /Падает вход/ })).focus();
        await user.keyboard('{Shift>}{ArrowRight}{/Shift}');

        await waitFor(() => expect(keysIn('Review')).toEqual(['TKT-2']));
        await waitFor(() => expect(requests).toEqual([['TKT-2', { status: 'review' }]]));
        expect(screen.getAllByRole('status').map((live) => live.textContent)).toContain(
          'TKT-2 перемещена в Review',
        );
        await waitFor(() =>
          expect(screen.getByRole('button', { name: /Падает вход/ })).toHaveFocus(),
        );
      });
    });
  });
});
