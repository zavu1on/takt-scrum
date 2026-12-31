import { act, screen, waitFor } from '@testing-library/react';
import { focusManager, QueryClient } from '@tanstack/react-query';
import type { BoardIssue } from '@takt/contracts';
import { onTestFinished, vi } from 'vitest';
import { liveEventSources } from '@/test/event-source';
import { holdReads } from '@/test/held-reads';
import { makeBoardIssue } from '@/test/issues';
import { BOARD_URL, cardIn, column, form, openBoard, signedInBoard, stream } from './live-board';

const moved = (issue: BoardIssue, status: BoardIssue['status']) => ({ ...issue, status });

describe('ProjectBoardPage: changes of other members', () => {
  it('shows a move of another member with the new counts when a board message arrives', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    expect(source.url).toMatch(/^\/api\/organizations\/[^/]+\/projects\/TKT\/updates$/);
    expect(cardIn('To Do', 'Форма входа')).toBeInTheDocument();

    served.issues = [moved(served.issues[0]!, 'in_progress')];
    source.send({ kind: 'board' });

    await waitFor(() => expect(cardIn('In Progress', 'Форма входа')).toBeInTheDocument(), {
      timeout: 1000,
    });
    expect(cardIn('To Do', 'Форма входа')).not.toBeInTheDocument();
    expect(column('To Do')).toHaveAccessibleName('To Do 0');
    expect(column('In Progress')).toHaveAccessibleName('In Progress 1');
  });

  it('shows a move to a Viewer', async () => {
    const served = signedInBoard([form()], {
      role: 'viewer',
      scrumRole: null,
      permissions: ['view'],
    });
    const source = await openBoard(served);

    served.issues = [moved(served.issues[0]!, 'review')];
    source.send({ kind: 'board' });

    await waitFor(() => expect(cardIn('Review', 'Форма входа')).toBeInTheDocument());
  });

  it('shows an issue that came to the sprint and drops one that left it', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);

    served.issues = [...served.issues, makeBoardIssue({ key: 'TKT-4', title: 'Отчёт' })];
    source.send({ kind: 'board' });
    await waitFor(() => expect(cardIn('To Do', 'Отчёт')).toBeInTheDocument());

    served.issues = served.issues.filter((issue) => issue.key !== 'TKT-1');
    source.send({ kind: 'board' });
    await waitFor(() => expect(cardIn('To Do', 'Форма входа')).not.toBeInTheDocument());
  });

  it('keeps the focus on a card that another member moved', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    cardIn('To Do', 'Форма входа')!.focus();

    served.issues = [moved(served.issues[0]!, 'in_progress')];
    source.send({ kind: 'board' });

    await waitFor(() => expect(cardIn('In Progress', 'Форма входа')).toHaveFocus());
  });

  it('reads nothing for a retro message, an unknown kind and a broken message', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    const reads = served.reads;

    source.send({ kind: 'retro' });
    source.send('{"kind":"backlog"}');
    source.send('not json');
    served.issues = [moved(served.issues[0]!, 'done')];
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(served.reads).toBe(reads);
    expect(cardIn('To Do', 'Форма входа')).toBeInTheDocument();
  });
});

describe('ProjectBoardPage: the other changes of the board', () => {
  it('shows a new priority after the return to the window', async () => {
    const served = signedInBoard();
    await openBoard(served);
    expect(screen.queryByText('Срочный')).not.toBeInTheDocument();

    served.issues = [{ ...served.issues[0]!, priority: 'urgent' }];
    onTestFinished(() => focusManager.setFocused(undefined));
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true));

    await waitFor(() => expect(cardIn('To Do', 'Форма входа')).toHaveAccessibleName(/Срочный/));
  });
});

/** A client that does not read again on the return to the window, so only the stream can. */
const streamOnlyClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });

describe('ProjectBoardPage: without a connection', () => {
  it('connects again after a break and shows what has changed without it', async () => {
    const served = signedInBoard();
    const source = await openBoard(served, streamOnlyClient());

    source.fail();
    expect(source.closed).toBe(true);
    served.issues = [moved(served.issues[0]!, 'done')];
    const next = await stream();
    next.open();

    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('waits twice as long after each failure, up to 30 seconds, and starts again after an open', async () => {
    const served = signedInBoard();
    let source = await openBoard(served);
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());

    const failsAndRetriesAfter = async (seconds: number) => {
      source.fail();
      await act(() => vi.advanceTimersByTimeAsync(seconds * 1000 - 1));
      expect(liveEventSources()).toHaveLength(0);
      await act(() => vi.advanceTimersByTimeAsync(1));
      expect(liveEventSources()).toHaveLength(1);
      source = liveEventSources()[0]!;
    };

    for (const seconds of [1, 2, 4, 8, 16, 30, 30]) await failsAndRetriesAfter(seconds);
    source.open();
    await failsAndRetriesAfter(1);
  });
});

describe('ProjectBoardPage: signals during own actions', () => {
  it('reads the board once after the own actions have ended', async () => {
    const served = signedInBoard();
    const queryClient = streamOnlyClient();
    const source = await openBoard(served, queryClient);
    let finish!: () => void;
    const action = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => new Promise<void>((resolve) => (finish = resolve)) });
    const done = action.execute(undefined);
    await waitFor(() => expect(finish).toBeDefined());
    const reads = served.reads;

    served.issues = [moved(served.issues[0]!, 'done')];
    source.send({ kind: 'board' });
    source.send({ kind: 'board' });
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(served.reads).toBe(reads);

    await act(async () => {
      finish();
      await done;
    });

    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(served.reads).toBe(reads + 1);
  });

  it('waits for a read that still runs when the own actions have ended', async () => {
    const served = signedInBoard();
    const queryClient = streamOnlyClient();
    const source = await openBoard(served, queryClient);
    const held = holdBoardReads(served);
    const reads = served.reads;
    source.send({ kind: 'board' });
    await waitFor(() => expect(served.reads).toBe(reads + 1));
    let finish!: () => void;
    const action = queryClient
      .getMutationCache()
      .build(queryClient, { mutationFn: () => new Promise<void>((resolve) => (finish = resolve)) });
    const done = action.execute(undefined);
    await waitFor(() => expect(finish).toBeDefined());

    served.issues = [moved(served.issues[0]!, 'done')];
    source.send({ kind: 'board' });
    await act(async () => {
      finish();
      await done;
    });
    await pause();
    expect(served.reads).toBe(reads + 1);

    held.answer();
    await waitFor(() => expect(served.reads).toBe(reads + 2));
    held.answer();
    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());
  });
});

const pause = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

/** Holds back every following read of the board. */
const holdBoardReads = (served: ReturnType<typeof signedInBoard>) =>
  holdReads(BOARD_URL, served, () => ({ sprint: served.sprint, issues: served.issues }));

describe('ProjectBoardPage: a burst of messages', () => {
  it('lets the running read end and reads once more after it', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    const held = holdBoardReads(served);
    const reads = served.reads;

    served.issues = [moved(served.issues[0]!, 'in_progress')];
    source.send({ kind: 'board' });
    await waitFor(() => expect(served.reads).toBe(reads + 1));

    served.issues = [moved(served.issues[0]!, 'done')];
    for (let message = 0; message < 3; message += 1) {
      source.send({ kind: 'board' });
      await pause();
    }
    expect(served.reads).toBe(reads + 1);

    // The first answer reaches the screen, so its read was not cancelled.
    held.answer();
    await waitFor(() => expect(cardIn('In Progress', 'Форма входа')).toBeInTheDocument());
    await waitFor(() => expect(served.reads).toBe(reads + 2));

    held.answer();
    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());
    await pause();
    expect(served.reads).toBe(reads + 2);
  });

  it('reads at once for the first message when nothing is running', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    await pause();
    const held = holdBoardReads(served);
    const reads = served.reads;

    source.send({ kind: 'board' });
    await pause();

    expect(served.reads).toBe(reads + 1);
    held.answer();
  });

  it('reads again after a read that has failed', async () => {
    const served = signedInBoard();
    const source = await openBoard(served);
    const held = holdBoardReads(served);
    const reads = served.reads;

    source.send({ kind: 'board' });
    await waitFor(() => expect(served.reads).toBe(reads + 1));
    served.issues = [moved(served.issues[0]!, 'done')];
    source.send({ kind: 'board' });
    await pause();
    held.fail();

    await waitFor(() => expect(served.reads).toBe(reads + 2));
    held.answer();
    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());
    await pause();
    expect(served.reads).toBe(reads + 2);
  });
});

/** Hides or shows the tab, as a switch to another one does. */
function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  act(() => void document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
}

describe('ProjectBoardPage: a hidden tab', () => {
  it('holds no connection while hidden and reads the board again on the return', async () => {
    onTestFinished(() => void vi.restoreAllMocks());
    const served = signedInBoard();
    const source = await openBoard(served, streamOnlyClient());

    setVisibility('hidden');
    expect(source.closed).toBe(true);
    served.issues = [moved(served.issues[0]!, 'done')];
    expect(liveEventSources()).toHaveLength(0);

    setVisibility('visible');
    const next = await stream();
    next.open();
    await waitFor(() => expect(cardIn('Done', 'Форма входа')).toBeInTheDocument());

    served.issues = [moved(served.issues[0]!, 'review')];
    next.send({ kind: 'board' });
    await waitFor(() => expect(cardIn('Review', 'Форма входа')).toBeInTheDocument());
  });

  it('does not connect again while the tab is hidden', async () => {
    onTestFinished(() => void vi.restoreAllMocks());
    const served = signedInBoard();
    const source = await openBoard(served);
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());

    source.fail();
    setVisibility('hidden');
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(liveEventSources()).toHaveLength(0);
  });
});
