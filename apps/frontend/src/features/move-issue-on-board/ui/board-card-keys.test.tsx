import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { BoardIssue } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { issueIsMovedOnBoard, makeBoardIssue } from '@/test/issues';
import { server } from '@/test/server';
import { renderBoard } from './test-board';

/** A board that keeps the moves, so the board read after a move shows the new status. */
function serveBoard(issues: BoardIssue[]) {
  const requests: unknown[] = [];
  server.use(
    http.get('*/api/organizations/:orgId/projects/:key/board', () =>
      HttpResponse.json({ sprint: null, issues }),
    ),
    issueIsMovedOnBoard((ref, body) => {
      requests.push([ref, body]);
      const index = issues.findIndex(({ key }) => key === ref);
      issues[index] = { ...issues[index]!, status: body.status };
    }),
  );
  return requests;
}

async function focusCard(name: RegExp) {
  const card = await screen.findByRole('button', { name });
  card.focus();
  return card;
}

const cardsIn = (column: string) =>
  within(screen.getByRole('region', { name: column })).queryAllByRole('button');

describe('keys of a board card', () => {
  it('moves a card to the next column on Shift+Right, announces it and keeps the focus', async () => {
    const requests = serveBoard([
      makeBoardIssue({ key: 'TKT-1', title: 'Форма входа', status: 'in_progress' }),
    ]);
    const user = userEvent.setup();
    renderBoard();
    await focusCard(/Форма входа/);

    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');

    await waitFor(() => expect(requests).toEqual([['TKT-1', { status: 'review' }]]));
    // dnd-kit has a live region of its own, so the text is looked for in all of them.
    expect(screen.getAllByRole('status').map((region) => region.textContent)).toContain(
      'TKT-1 перемещена в Review',
    );
    await waitFor(() => expect(cardsIn('review')).toHaveLength(1));
    expect(cardsIn('review')[0]).toHaveFocus();
  });

  it('moves a card from Done one column left on Shift+Left', async () => {
    const requests = serveBoard([
      makeBoardIssue({ key: 'TKT-2', title: 'Починить выход', status: 'done' }),
    ]);
    const user = userEvent.setup();
    renderBoard();
    await focusCard(/Починить выход/);

    await user.keyboard('{Shift>}{ArrowLeft}{/Shift}');

    await waitFor(() => expect(requests).toEqual([['TKT-2', { status: 'review' }]]));
    await waitFor(() => expect(cardsIn('review')).toHaveLength(1));
  });

  it('moves a card of status backlog from To Do to In Progress on Shift+Right', async () => {
    const requests = serveBoard([
      makeBoardIssue({ key: 'TKT-7', title: 'Старая задача', status: 'backlog' }),
    ]);
    const user = userEvent.setup();
    renderBoard();
    await focusCard(/Старая задача/);

    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');

    await waitFor(() => expect(requests).toEqual([['TKT-7', { status: 'in_progress' }]]));
  });

  it.each([
    ['todo', 'ArrowLeft'],
    ['done', 'ArrowRight'],
  ] as const)('sends nothing beyond the edge: %s on %s', async (status, arrow) => {
    const requests = serveBoard([makeBoardIssue({ key: 'TKT-3', title: 'Отчёт', status })]);
    const user = userEvent.setup();
    renderBoard();
    const card = await focusCard(/Отчёт/);

    await user.keyboard(`{Shift>}{${arrow}}{/Shift}`);
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(requests).toEqual([]);
    expect(card).toHaveFocus();
  });

  it('does nothing without the move_issues permission', async () => {
    const requests = serveBoard([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })]);
    const user = userEvent.setup();
    renderBoard({ canMove: false });
    await focusCard(/Форма входа/);

    await user.keyboard('{Shift>}{ArrowRight}{/Shift}');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(requests).toEqual([]);
    expect(cardsIn('todo')).toHaveLength(1);
  });

  it('ignores the arrow without Shift', async () => {
    const requests = serveBoard([makeBoardIssue({ key: 'TKT-1', title: 'Форма входа' })]);
    const user = userEvent.setup();
    renderBoard();
    await focusCard(/Форма входа/);

    await user.keyboard('{ArrowRight}');
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(requests).toEqual([]);
  });
});
