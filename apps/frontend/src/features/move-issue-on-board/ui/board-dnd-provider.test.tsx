import { screen, waitFor, within } from '@testing-library/react';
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
});
