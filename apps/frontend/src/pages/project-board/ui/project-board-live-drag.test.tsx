import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager } from '@tanstack/react-query';
import type { BoardIssue } from '@takt/contracts';
import { onTestFinished } from 'vitest';
import { http, HttpResponse } from 'msw';
import { issueIsMovedOnBoard, issueMoveOnBoardFails, makeBoardIssue } from '@/test/issues';
import { server } from '@/test/server';
import { cardIn, column, form, openBoard, signedInBoard } from './live-board';

const COLUMN_WIDTH = 300;
const NAMES = ['To Do', 'In Progress', 'Review', 'Done'];

/** jsdom has no layout, so every column gets a rect by its place on the board. */
function layOutColumns() {
  const original = Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const section =
      this.closest('section[aria-labelledby]') ??
      this.querySelector(':scope > section[aria-labelledby]');
    const name = section?.querySelector('h3')?.textContent ?? '';
    const index = NAMES.findIndex((title) => name.startsWith(title));
    if (index === -1) return original.call(this);
    return DOMRect.fromRect({ x: index * COLUMN_WIDTH, y: 0, width: COLUMN_WIDTH, height: 600 });
  };
  return () => {
    Element.prototype.getBoundingClientRect = original;
  };
}

const at = (name: string) => ({
  clientX: NAMES.indexOf(name) * COLUMN_WIDTH + 100,
  clientY: 60,
});

/** Takes a card by the mouse from To Do and holds it. The returned call drops it on a column. */
async function liftFromToDo(title: string) {
  const user = userEvent.setup();
  await user.pointer([
    { keys: '[MouseLeft>]', target: cardIn('To Do', title)!, coords: at('To Do') },
    { coords: { clientX: 110, clientY: 60 } },
  ]);
  return async (name: string) => {
    const target = column(name);
    await user.pointer([
      { target, coords: at(name) },
      { target, coords: at(name) },
      { keys: '[/MouseLeft]', target },
    ]);
    // dnd-kit swallows the click that follows a drag for 50 ms. The next test must not meet it.
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
  };
}

const report = () => makeBoardIssue({ key: 'TKT-2', title: 'Отчёт', status: 'todo' });

const withStatus = (issues: BoardIssue[], key: string, status: BoardIssue['status']) =>
  issues.map((issue) => (issue.key === key ? { ...issue, status } : issue));

/** The server keeps a move of the user, as the real one does. */
function serverKeepsMoves(served: { issues: BoardIssue[] }) {
  const moves: unknown[] = [];
  return {
    moves,
    handler: issueIsMovedOnBoard((key, body) => {
      moves.push([key, body]);
      served.issues = withStatus(served.issues, key, body.status);
    }),
  };
}

describe('ProjectBoardPage: a drag and the changes of others', () => {
  let restoreRects = () => undefined as void;
  beforeEach(() => {
    restoreRects = layOutColumns();
  });
  afterEach(() => restoreRects());

  it('does not change while the card is held and shows the move of another member on the drop', async () => {
    const served = signedInBoard([form(), report()]);
    const moves = serverKeepsMoves(served);
    const source = await openBoard(served);
    server.use(moves.handler);
    const drop = await liftFromToDo('Форма входа');

    served.issues = withStatus(served.issues, 'TKT-2', 'done');
    const reads = served.reads;
    source.send({ kind: 'board' });
    await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(cardIn('To Do', 'Отчёт')).toBeInTheDocument();

    await drop('In Progress');

    await waitFor(() => expect(cardIn('Done', 'Отчёт')).toBeInTheDocument());
    expect(cardIn('In Progress', 'Форма входа')).toBeInTheDocument();
    expect(moves.moves).toEqual([['TKT-1', { status: 'in_progress' }]]);
  });

  it('keeps the drag of a card that another member moved and applies the drop', async () => {
    const served = signedInBoard();
    const moves = serverKeepsMoves(served);
    const source = await openBoard(served);
    server.use(moves.handler);
    const drop = await liftFromToDo('Форма входа');

    served.issues = withStatus(served.issues, 'TKT-1', 'review');
    const reads = served.reads;
    source.send({ kind: 'board' });
    await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(cardIn('To Do', 'Форма входа')).toBeInTheDocument();

    await drop('Done');

    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());
    expect(moves.moves).toEqual([['TKT-1', { status: 'done' }]]);
    expect(served.issues[0]!.status).toBe('done');
  });

  it('says that the issue has left the sprint when its card is dropped', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    server.use(issueMoveOnBoardFails(409, 'ISSUE_NOT_ON_BOARD'));
    const drop = await liftFromToDo('Форма входа');

    served.issues = [];
    const reads = served.reads;
    source.send({ kind: 'board' });
    await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(cardIn('To Do', 'Форма входа')).toBeInTheDocument();

    await drop('In Progress');

    expect(await screen.findByText('Задача больше не в активном спринте')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Форма входа/ })).not.toBeInTheDocument();
  });

  it('does not change while the card is held on the return to the window', async () => {
    const served = signedInBoard([form(), report()]);
    await openBoard(served);
    const drop = await liftFromToDo('Форма входа');

    served.issues = withStatus(served.issues, 'TKT-2', 'done');
    const reads = served.reads;
    onTestFinished(() => focusManager.setFocused(undefined));
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));
    await waitFor(() => expect(served.reads).toBeGreaterThan(reads));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(cardIn('To Do', 'Отчёт')).toBeInTheDocument();

    await drop('To Do');

    await waitFor(() => expect(cardIn('Done', 'Отчёт')).toBeInTheDocument());
  });
});

describe('ProjectBoardPage: an own action and the changes of others', () => {
  let restoreRects = () => undefined as void;
  beforeEach(() => {
    restoreRects = layOutColumns();
  });
  afterEach(() => restoreRects());

  it('keeps the moved card in place until the server answers, then shows the other change', async () => {
    const served = signedInBoard([form(), report()]);
    const source = await openBoard(served);
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.put(
        '*/api/organizations/:orgId/projects/:key/issues/:issueRef/board-status',
        async () => {
          await answered;
          served.issues = withStatus(served.issues, 'TKT-1', 'review');
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
    const drop = await liftFromToDo('Форма входа');
    await drop('Review');

    served.issues = withStatus(served.issues, 'TKT-2', 'done');
    source.send({ kind: 'board' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
    expect(cardIn('Review', 'Форма входа')).toBeInTheDocument();
    expect(cardIn('To Do', 'Отчёт')).toBeInTheDocument();

    answer();

    await waitFor(() => expect(cardIn('Done', 'Отчёт')).toBeInTheDocument());
    expect(cardIn('Review', 'Форма входа')).toBeInTheDocument();
  });
});
