import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BOARD_COLUMNS } from '@/entities/issue';
import { http, HttpResponse } from 'msw';
import { boardIs, issueIsMovedOnBoard, makeBoardIssue } from '@/test/issues';
import { server } from '@/test/server';
import { COLUMN_WIDTH, renderBoard } from './test-board';

/** jsdom has no layout, so every column gets a rect by its place among the columns. */
function layOutColumns() {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const section = this.closest('section[aria-label]');
    if (!section) return original.call(this);
    const left = BOARD_COLUMNS.indexOf(section.getAttribute('aria-label') as never) * COLUMN_WIDTH;
    return DOMRect.fromRect({ x: left, y: 0, width: COLUMN_WIDTH, height: 600 });
  };
  return () => {
    Element.prototype.getBoundingClientRect = original;
  };
}

function columnX(status: (typeof BOARD_COLUMNS)[number]) {
  return BOARD_COLUMNS.indexOf(status) * COLUMN_WIDTH + 100;
}

function titlesIn(status: string) {
  return within(screen.getByRole('region', { name: status }))
    .queryAllByRole('button')
    .map((card) => card.textContent ?? '');
}

/** Drags a card with the mouse: a press, steps past the 6 px threshold, the target and a release. */
async function drag(user: ReturnType<typeof userEvent.setup>, card: HTMLElement, toX: number) {
  const target = screen.getAllByRole('region')[Math.floor(toX / COLUMN_WIDTH)]!;
  await user.pointer([
    { keys: '[MouseLeft>]', target: card, coords: { clientX: 100, clientY: 50 } },
    { coords: { clientX: 110, clientY: 50 } },
    { target, coords: { clientX: toX, clientY: 60 } },
    { target, coords: { clientX: toX, clientY: 60 } },
    { keys: '[/MouseLeft]', target },
  ]);
  // dnd-kit swallows the click that follows a drag for 50 ms. The next test must not meet it.
  await new Promise((resolve) => setTimeout(resolve, 60));
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const at = (clientX: number) => ({ clientX, clientY: 50 });

/** The texts of all live regions, the one of dnd-kit among them. */
const spoken = () => screen.getAllByRole('status').map((live) => live.textContent);

/**
 * One finger on the card that goes to `toX`. A browser sends both pointer and touch events for it,
 * and user-event sends no touch events, so the two are fired by hand.
 * @param holdMs How long the finger rests on the card before it moves.
 */
async function touch(card: HTMLElement, toX: number, holdMs: number) {
  const pointer = { pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0 };
  const finger = (clientX: number) => [{ identifier: 1, target: card, ...at(clientX) }];

  fireEvent.pointerDown(card, { ...pointer, ...at(100) });
  fireEvent.touchStart(card, { touches: finger(100), changedTouches: finger(100) });
  await act(() => wait(holdMs));
  for (const x of [110, toX, toX]) {
    fireEvent.pointerMove(card, { ...pointer, ...at(x) });
    fireEvent.touchMove(card, { touches: finger(x), changedTouches: finger(x) });
    await act(() => wait(0));
  }
  fireEvent.pointerUp(card, { ...pointer, ...at(toX) });
  fireEvent.touchEnd(card, { touches: [], changedTouches: finger(toX) });
  await act(() => wait(60));
}

describe('BoardDndProvider', () => {
  let restoreRects = () => undefined as void;
  beforeEach(() => {
    restoreRects = layOutColumns();
  });
  afterEach(() => restoreRects());

  it('sends the status of the column the card is dropped on', async () => {
    const requests: unknown[] = [];
    const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
    server.use(
      // The server keeps the new status, so the board read after the move shows it.
      http.get('*/api/organizations/:orgId/projects/:key/board', () =>
        HttpResponse.json({ sprint: null, issues }),
      ),
      issueIsMovedOnBoard((ref, body) => {
        requests.push([ref, body]);
        issues[0] = { ...issues[0]!, status: body.status };
      }),
    );
    const user = userEvent.setup();
    renderBoard();
    const card = await screen.findByRole('button', { name: /Форма входа/ });

    await drag(user, card, columnX('in_progress'));

    await waitFor(() => expect(requests).toEqual([['TKT-1', { status: 'in_progress' }]]));
    await waitFor(() => expect(titlesIn('in_progress')).toHaveLength(1));
    expect(titlesIn('todo')).toEqual([]);
  });

  it('sends nothing when the card is dropped on its own column', async () => {
    const requests: unknown[] = [];
    server.use(
      boardIs([
        makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' }),
        makeBoardIssue({ key: 'TKT-3', title: 'Отчёт', status: 'todo' }),
      ]),
      issueIsMovedOnBoard((ref, body) => requests.push([ref, body])),
    );
    const user = userEvent.setup();
    renderBoard();
    const card = await screen.findByRole('button', { name: /Форма входа/ });

    await drag(user, card, columnX('todo') + 50);

    expect(requests).toEqual([]);
    expect(titlesIn('todo')).toHaveLength(2);
    expect(titlesIn('todo')[0]).toContain('Форма входа');
  });

  it('opens the card by a click and sends no move', async () => {
    const requests: unknown[] = [];
    const opened: string[] = [];
    server.use(
      boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]),
      issueIsMovedOnBoard((ref, body) => requests.push([ref, body])),
    );
    const user = userEvent.setup();
    renderBoard({ onOpen: (key) => opened.push(key) });

    const card = await screen.findByRole('button', { name: /Форма входа/ });
    await user.click(card);

    expect(opened).toEqual(['TKT-1']);
    expect(requests).toEqual([]);
  });

  it('opens the card by Enter', async () => {
    const opened: string[] = [];
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })]));
    const user = userEvent.setup();
    renderBoard({ onOpen: (key) => opened.push(key) });
    (await screen.findByRole('button', { name: /Форма входа/ })).focus();

    await user.keyboard('{Enter}');

    expect(opened).toEqual(['TKT-1']);
  });

  it('does not drag a card without the move_issues permission, but still opens it', async () => {
    const requests: unknown[] = [];
    const opened: string[] = [];
    server.use(
      boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]),
      issueIsMovedOnBoard((ref, body) => requests.push([ref, body])),
    );
    const user = userEvent.setup();
    renderBoard({ canMove: false, onOpen: (key) => opened.push(key) });
    const card = await screen.findByRole('button', { name: /Форма входа/ });

    await drag(user, card, columnX('in_progress'));
    await user.click(card);

    expect(requests).toEqual([]);
    expect(titlesIn('todo')).toHaveLength(1);
    expect(opened).toEqual(['TKT-1']);
  });

  it('shows a lifted copy of the card under the pointer, only for the eyes', async () => {
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]));
    const user = userEvent.setup();
    renderBoard();
    const card = await screen.findByRole('button', { name: /Форма входа/ });

    await user.pointer([
      { keys: '[MouseLeft>]', target: card, coords: { clientX: 100, clientY: 50 } },
      { coords: { clientX: 130, clientY: 80 } },
    ]);

    const [, copy] = screen.getAllByText('Форма входа');
    const lifted = copy!.closest('[aria-hidden="true"]');
    expect(lifted).not.toBeNull();
    expect(lifted!.querySelector('[tabindex], [role="button"]')).toBeNull();
    expect(lifted).not.toHaveAttribute('tabindex');
    expect(screen.getAllByRole('button', { name: /Форма входа/ })).toHaveLength(1);

    await user.pointer({ keys: '[/MouseLeft]' });
    await waitFor(() => expect(screen.getAllByText('Форма входа')).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 60));
  });

  it('leaves a short touch swipe on a card to the browser, so it moves nothing', async () => {
    const requests: unknown[] = [];
    server.use(
      boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]),
      issueIsMovedOnBoard((ref, body) => requests.push([ref, body])),
    );
    renderBoard();
    const card = await screen.findByRole('button', { name: /Форма входа/ });

    await touch(card, columnX('in_progress'), 0);

    expect(requests).toEqual([]);
    expect(titlesIn('todo')).toHaveLength(1);
    // Without `touch-action: none` the browser can scroll the page from the card.
    expect(card).not.toHaveClass('touch-none');
  });

  it('moves a card by a long press and a touch move', async () => {
    const requests: unknown[] = [];
    server.use(
      boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]),
      issueIsMovedOnBoard((ref, body) => requests.push([ref, body])),
    );
    renderBoard();
    const card = await screen.findByRole('button', { name: /Форма входа/ });

    await touch(card, columnX('in_progress'), 300);

    await waitFor(() => expect(requests).toEqual([['TKT-1', { status: 'in_progress' }]]));
  });

  it('tells a screen reader in Russian how to move a card by the keys', async () => {
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]));
    renderBoard();

    const card = await screen.findByRole('button', { name: /Форма входа/ });

    expect(card).toHaveAccessibleDescription(
      'Чтобы переместить задачу в соседнюю колонку, нажмите Shift+→ или Shift+←. ' +
        'Чтобы открыть карточку задачи, нажмите Enter.',
    );
    expect(card).toHaveAttribute('aria-roledescription', 'перетаскиваемая карточка');
  });

  it('announces the drag in Russian', async () => {
    const issues = [makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })];
    server.use(
      boardIs(issues),
      issueIsMovedOnBoard(() => undefined),
    );
    const user = userEvent.setup();
    renderBoard();
    const card = await screen.findByRole('button', { name: /Форма входа/ });
    const target = screen.getByRole('region', { name: 'in_progress' });
    const coords = { clientX: columnX('in_progress'), clientY: 60 };

    await user.pointer([
      { keys: '[MouseLeft>]', target: card, coords: { clientX: 100, clientY: 50 } },
      { coords: { clientX: 110, clientY: 50 } },
    ]);
    await waitFor(() => expect(spoken()).toContain('TKT-1 над колонкой To Do'));

    await user.pointer([
      { target, coords },
      { target, coords },
    ]);
    await waitFor(() => expect(spoken()).toContain('TKT-1 над колонкой In Progress'));

    await user.pointer({ keys: '[/MouseLeft]', target });
    await waitFor(() => expect(spoken()).toContain('TKT-1 перемещена в In Progress'));
    await wait(60);
  });

  it('keeps a card of a viewer an enabled button without drag instructions', async () => {
    server.use(boardIs([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'todo' })]));
    renderBoard({ canMove: false });

    const card = await screen.findByRole('button', { name: /Форма входа/ });

    expect(card).not.toHaveAttribute('aria-disabled');
    expect(card).not.toHaveAttribute('aria-describedby');
    expect(card).not.toHaveAttribute('aria-roledescription');
    expect(card).toHaveAttribute('tabindex', '0');
  });
});
