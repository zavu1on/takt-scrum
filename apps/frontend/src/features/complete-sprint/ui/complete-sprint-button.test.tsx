import type { BacklogResponse, BoardResponse } from '@takt/contracts';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { issueKeys } from '@/entities/issue';
import { pulseKeys } from '@/entities/pulse';
import { sprintKeys } from '@/entities/sprint';
import { ThemeProvider } from '@/shared/lib/theme';
import { Toaster } from '@/shared/ui/sonner';
import { makeBoardIssue, makeSprint, makeSprintSection } from '@/test/issues';
import { makeSprintPulse, SPRINT_PULSE_PATH, sprintPulseFails, sprintPulseIs } from '@/test/pulse';
import { server } from '@/test/server';
import { sprintCompletionFails, sprintDefaultsAre, sprintIsCompleted } from '@/test/sprints';
import { CompleteSprintButton } from '../index';

const ORG_ID = '6f1c2a52-6a0e-4a3b-9d61-000000000001';
const BOARD = '*/api/organizations/:orgId/projects/:key/board';
const BACKLOG = '*/api/organizations/:orgId/projects/:key/backlog';

const sprint = makeSprint({
  number: 1,
  name: 'Спринт 1',
  status: 'active',
  committedPoints: 8,
});
const done = makeBoardIssue({ key: 'TKT-1', title: 'Первая', status: 'done', storyPoints: 5 });
const open = makeBoardIssue({
  key: 'TKT-2',
  title: 'Вторая',
  status: 'in_progress',
  storyPoints: 3,
});

const boardWith = (issues: BoardResponse['issues'], of = sprint): BoardResponse => ({
  sprint: of,
  issues,
});

const backlogWith = (...planned: ReturnType<typeof makeSprintSection>[]): BacklogResponse => ({
  sections: [makeSprintSection(sprint), ...planned, { kind: 'backlog', issues: [] }],
  velocity: null,
  velocitySprints: 0,
});

function serverHas(board = boardWith([done, open]), backlog = backlogWith()) {
  server.use(
    http.get(BOARD, () => HttpResponse.json(board)),
    http.get(BACKLOG, () => HttpResponse.json(backlog)),
  );
}

function setup(prepare?: (client: QueryClient) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  prepare?.(client);
  const onCompleted = vi.fn<() => void>();
  render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <CompleteSprintButton
          organizationId={ORG_ID}
          projectKey="TKT"
          sprint={sprint}
          onCompleted={onCompleted}
          onOpenChange={() => {}}
        />
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>,
  );
  return { client, onCompleted, user: userEvent.setup() };
}

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Завершить спринт' }));
  return screen.findByRole('dialog', { name: 'Завершить «Спринт 1»' });
}

const submit = (dialog: HTMLElement) =>
  within(dialog).getByRole('button', { name: 'Завершить спринт' });

async function openReady(user: ReturnType<typeof userEvent.setup>) {
  const dialog = await openDialog(user);
  await within(dialog).findByText(/^Коммит:/);
  return dialog;
}

type User = ReturnType<typeof userEvent.setup>;

const closeButton = () => screen.queryByRole('button', { name: 'Close' });
const clickOutside = (user: User) =>
  user.click(document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]')!);
const cancel = (dialog: HTMLElement) => within(dialog).getByRole('button', { name: 'Отмена' });

/** Holds the answer to the completion until `release` is called. */
function completionIsHeld(status: 200 | 500) {
  const gate = { release: () => {} };
  const released = new Promise<void>((resolve) => {
    gate.release = resolve;
  });
  server.use(
    http.post('*/api/organizations/:orgId/projects/:key/sprints/:sprintId/complete', async () => {
      await released;
      return status === 200
        ? HttpResponse.json({ ...sprint, status: 'completed' })
        : HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status });
    }),
  );
  return () => gate.release();
}

/** Each way of the user to close the dialog, with what it looks like while the request runs. */
const CLOSING_WAYS: [
  string,
  (user: User, dialog: HTMLElement) => Promise<void>,
  (user: User, dialog: HTMLElement) => Promise<void>,
][] = [
  [
    '«Отмена»',
    (user, dialog) => user.click(cancel(dialog)),
    async (user, dialog) => {
      expect(cancel(dialog)).toBeDisabled();
      await user.click(cancel(dialog));
    },
  ],
  ['Esc', (user) => user.keyboard('{Escape}'), (user) => user.keyboard('{Escape}')],
  [
    'the close button',
    (user) => user.click(closeButton()!),
    async () => expect(closeButton()).not.toBeInTheDocument(),
  ],
  ['a click outside', clickOutside, clickOutside],
];

describe('CompleteSprintButton', () => {
  beforeEach(() => server.use(sprintPulseIs()));

  it('loads fresh data over an old cache and keeps the submit disabled until then', async () => {
    let release = false;
    server.use(
      http.get(BOARD, async () => {
        await vi.waitUntil(() => release);
        return HttpResponse.json(boardWith([done, open]));
      }),
      http.get(BACKLOG, () => HttpResponse.json(backlogWith())),
      http.get('*/api/organizations/:orgId/projects/:key/sprints/defaults', () =>
        HttpResponse.json({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      ),
    );
    const { user } = setup((client) => {
      client.setQueryData(issueKeys.board(ORG_ID, 'TKT'), boardWith([open]));
      client.setQueryData(issueKeys.backlog(ORG_ID, 'TKT'), backlogWith());
    });
    const dialog = await openDialog(user);

    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(submit(dialog)).toBeDisabled();
    expect(dialog).not.toHaveTextContent('Коммит');

    release = true;
    expect(
      await within(dialog).findByText('Коммит: 8 SP · Выполнено: 5 SP · 63%'),
    ).toBeInTheDocument();
  });

  it('lists the issues that are not done with key, title, status and estimate', async () => {
    serverHas(undefined, backlogWith(makeSprintSection(makeSprint({ name: 'Релиз 1.0' }))));
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Незакрытые задачи: 1')).toBeInTheDocument();
    const [item, ...others] = within(
      within(dialog).getByRole('list', { name: 'Незакрытые задачи: 1' }),
    ).getAllByRole('listitem');
    expect(others).toEqual([]);
    expect(item).toHaveTextContent('TKT-2');
    expect(item).toHaveTextContent('Вторая');
    expect(item).toHaveTextContent('In Progress');
    expect(item).toHaveTextContent('3 SP');
  });

  it('offers the backlog, selected, and the first planned sprint with its dates', async () => {
    const release = makeSprintSection(
      makeSprint({ name: 'Релиз 1.0', startDate: '2027-01-18', endDate: '2027-01-31' }),
    );
    const later = makeSprintSection(makeSprint({ name: 'Спринт 3', startDate: '2027-02-01' }));
    serverHas(undefined, backlogWith(release, later));
    const { user } = setup();
    const dialog = await openDialog(user);

    const group = await within(dialog).findByRole('radiogroup', {
      name: 'Куда перенести незакрытые задачи',
    });
    expect(within(group).getByRole('radio', { name: 'В бэклог' })).toBeChecked();
    expect(
      within(group).getByRole('radio', { name: 'В следующий спринт «Релиз 1.0», 18–31 янв.' }),
    ).not.toBeChecked();
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
  });

  it('offers a new sprint with the default number and dates without a planned one', async () => {
    serverHas();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/defaults', () =>
        HttpResponse.json({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      ),
    );
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(
      await within(dialog).findByRole('radio', {
        name: 'В новый спринт «Спринт 2», 18–31 янв.',
      }),
    ).not.toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'В бэклог' })).toBeChecked();
  });

  it('says that nothing is open and offers no choice when all issues are done', async () => {
    // No handler for the defaults: a request for them would fail the test.
    serverHas(boardWith([done]));
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Незакрытых задач нет')).toBeInTheDocument();
    expect(within(dialog).queryByRole('radiogroup')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
    expect(submit(dialog)).toBeEnabled();
  });

  it('shows a dash instead of the percent for a commitment of 0', async () => {
    const zero = { ...sprint, committedPoints: 0 };
    serverHas(boardWith([{ ...done, status: 'todo', storyPoints: null }], zero));
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/defaults', () =>
        HttpResponse.json({ number: 2, startDate: '2027-01-18', endDate: '2027-01-31' }),
      ),
    );
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(
      await within(dialog).findByText('Коммит: 0 SP · Выполнено: 0 SP · —'),
    ).toBeInTheDocument();
  });

  it('replaces the load error with the summary after «Повторить»', async () => {
    let fails = true;
    serverHas(boardWith([done]));
    server.use(
      http.get(BOARD, () =>
        fails
          ? HttpResponse.json(
              { statusCode: 500, error: 'Error', message: 'Failed' },
              { status: 500 },
            )
          : HttpResponse.json(boardWith([done])),
      ),
    );
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Не удалось загрузить сводку')).toBeInTheDocument();
    expect(submit(dialog)).toBeDisabled();
    fails = false;
    await user.click(within(dialog).getByRole('button', { name: 'Повторить' }));
    expect(
      await within(dialog).findByText('Коммит: 8 SP · Выполнено: 5 SP · 63%'),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText('Не удалось загрузить сводку')).not.toBeInTheDocument();
  });

  it('shows the load error, not the old cache, when the data cannot be read again', async () => {
    serverHas();
    server.use(
      http.get(BOARD, () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
      ),
    );
    const { user } = setup((client) => {
      client.setQueryData(issueKeys.board(ORG_ID, 'TKT'), boardWith([done]));
    });
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Не удалось загрузить сводку')).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('Коммит:');
    expect(submit(dialog)).toBeDisabled();
  });

  it('shows the Pulse of the sprint in the summary', async () => {
    serverHas(boardWith([done]));
    server.use(sprintPulseIs({ score: 76, zone: 'skip' }));
    const { user } = setup();
    const dialog = await openDialog(user);

    const line = await within(dialog).findByText('Пульс: 76 из 100 · Сбивка');
    expect(line.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  const cachedPulse = (client: QueryClient) =>
    client.setQueryData(pulseKeys.sprint(ORG_ID, 'TKT', sprint.id), makeSprintPulse());

  it('waits for a fresh Pulse instead of the cached one, without holding the submit', async () => {
    serverHas(boardWith([done]));
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get(SPRINT_PULSE_PATH, async () => {
        await released;
        return HttpResponse.json(makeSprintPulse({ score: 76, zone: 'skip' }));
      }),
    );
    const { user } = setup(cachedPulse);
    const dialog = await openReady(user);

    expect(dialog.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(dialog).not.toHaveTextContent('Пульс');
    expect(submit(dialog)).toBeEnabled();

    release();
    expect(await within(dialog).findByText('Пульс: 76 из 100 · Сбивка')).toBeInTheDocument();
    expect(dialog.querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('says that the Pulse did not load and still completes the sprint', async () => {
    serverHas();
    server.use(sprintPulseFails(500), sprintDefaultsAre(DEFAULTS), sprintIsCompleted(sprint));
    const { user, onCompleted } = setup(cachedPulse);
    const dialog = await openReady(user);

    expect(await within(dialog).findByText('Пульс: не удалось загрузить')).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('из 100');
    expect(dialog).toHaveTextContent('Коммит: 8 SP · Выполнено: 5 SP · 63%');
    expect(dialog).toHaveTextContent('Незакрытые задачи: 1');
    expect(dialog).not.toHaveTextContent('Не удалось загрузить сводку');
    await user.click(submit(dialog));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
  });

  describe('while the dialog polls the Pulse', () => {
    beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
    afterEach(() => vi.useRealTimers());

    const nextPoll = () => act(() => vi.advanceTimersByTimeAsync(20_000));

    /** Answers the Pulse with what `answer` returns at the moment, and counts the requests. */
    function pulseAnswers(answer: () => Response | Promise<Response>) {
      const pulse = { reads: 0, answer };
      server.use(
        http.get(SPRINT_PULSE_PATH, () => {
          pulse.reads += 1;
          return pulse.answer();
        }),
      );
      return pulse;
    }

    const score = (value: number, zone: 'steady' | 'skip') => () =>
      HttpResponse.json(makeSprintPulse({ score: value, zone }));

    const apiError = (status: number, code?: string) => () =>
      HttpResponse.json(
        { statusCode: status, error: 'Error', message: 'Failed', code },
        { status },
      );

    /** Waits for the request of a poll and gives its answer time to reach the screen. */
    async function polled(pulse: { reads: number }, reads: number) {
      await nextPoll();
      await waitFor(() => expect(pulse.reads).toBe(reads));
      await act(() => vi.advanceTimersByTimeAsync(1_000));
    }

    it('keeps the score after a failed poll and shows the score of the next good one', async () => {
      serverHas(boardWith([done]));
      const pulse = pulseAnswers(score(100, 'steady'));
      const { user } = setup();
      const dialog = await openReady(user);
      await within(dialog).findByText(/^Пульс: 100 из 100/);

      pulse.answer = apiError(500);
      await polled(pulse, 2);
      expect(dialog).toHaveTextContent('Пульс: 100 из 100');
      expect(dialog).not.toHaveTextContent('Пульс: не удалось загрузить');

      pulse.answer = score(76, 'skip');
      await polled(pulse, 3);
      expect(dialog).toHaveTextContent('Пульс: 76 из 100 · Сбивка');
    });

    it('keeps the score when another person completes the sprint', async () => {
      serverHas(boardWith([done]));
      const pulse = pulseAnswers(score(76, 'skip'));
      const { user } = setup();
      const dialog = await openReady(user);
      await within(dialog).findByText('Пульс: 76 из 100 · Сбивка');

      pulse.answer = apiError(409, 'SPRINT_NOT_ACTIVE');
      await polled(pulse, 2);

      expect(dialog).toHaveTextContent('Пульс: 76 из 100 · Сбивка');
      expect(dialog).not.toHaveTextContent('Пульс: не удалось загрузить');
    });

    it('keeps the failure text while the next poll runs, then shows its score', async () => {
      serverHas(boardWith([done]));
      const pulse = pulseAnswers(apiError(500));
      const { user } = setup();
      const dialog = await openReady(user);
      await within(dialog).findByText('Пульс: не удалось загрузить');

      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      pulse.answer = async () => {
        await released;
        return score(76, 'skip')();
      };
      await polled(pulse, 2);

      expect(dialog).toHaveTextContent('Пульс: не удалось загрузить');
      expect(dialog.querySelector('[aria-busy="true"]')).toBeNull();

      release();
      expect(await within(dialog).findByText('Пульс: 76 из 100 · Сбивка')).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent('Пульс: не удалось загрузить');
    });

    it('shows a new score that the clock dates like the cached one', async () => {
      // The clock stands still, as in the end-to-end tests: the two answers get the same time.
      vi.useRealTimers();
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T12:00:00Z') });
      serverHas(boardWith([done]));
      pulseAnswers(score(76, 'skip'));
      const { user } = setup(cachedPulse);
      const dialog = await openReady(user);

      expect(await within(dialog).findByText('Пульс: 76 из 100 · Сбивка')).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent('Пульс: не удалось загрузить');
    });

    it('keeps the cached score hidden while the poll after a failed first request runs', async () => {
      serverHas(boardWith([done]));
      const pulse = pulseAnswers(apiError(500));
      const { user } = setup(cachedPulse);
      const dialog = await openReady(user);
      await within(dialog).findByText('Пульс: не удалось загрузить');

      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      pulse.answer = async () => {
        await released;
        return score(76, 'skip')();
      };
      await polled(pulse, 2);

      expect(dialog).toHaveTextContent('Пульс: не удалось загрузить');
      expect(dialog).not.toHaveTextContent('из 100');

      release();
      expect(await within(dialog).findByText('Пульс: 76 из 100 · Сбивка')).toBeInTheDocument();
      expect(dialog).not.toHaveTextContent('Пульс: не удалось загрузить');
    });
  });

  it('shows the load error of the summary when the backlog does not load', async () => {
    serverHas(boardWith([done]));
    server.use(
      http.get(BACKLOG, () =>
        HttpResponse.json({ statusCode: 500, error: 'Error', message: 'Failed' }, { status: 500 }),
      ),
    );
    const { user } = setup();
    const dialog = await openDialog(user);

    expect(await within(dialog).findByText('Не удалось загрузить сводку')).toBeInTheDocument();
    expect(submit(dialog)).toBeDisabled();
  });

  const DEFAULTS = { number: 2, startDate: '2027-01-18', endDate: '2027-01-31' };

  it.each([
    ['В бэклог', { openIssuesTo: 'backlog' }],
    [
      'В новый спринт «Спринт 2», 18–31 янв.',
      { openIssuesTo: 'next_sprint', newSprintName: 'Спринт 2' },
    ],
  ])('completes the sprint with «%s», closes and calls onCompleted', async (choice, body) => {
    serverHas();
    const requests: unknown[] = [];
    server.use(
      sprintDefaultsAre(DEFAULTS),
      sprintIsCompleted(sprint, (request, sprintId) => requests.push({ request, sprintId })),
    );
    const { user, onCompleted } = setup();
    const dialog = await openReady(user);
    await user.click(within(dialog).getByRole('radio', { name: choice }));
    await user.click(submit(dialog));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(requests).toEqual([{ request: body, sprintId: sprint.id }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sends a valid sprint name with the move into a planned sprint', async () => {
    serverHas(undefined, backlogWith(makeSprintSection(makeSprint({ name: 'Релиз 1.0' }))));
    const requests: unknown[] = [];
    server.use(sprintIsCompleted(sprint, (request) => requests.push(request)));
    const { user, onCompleted } = setup();
    const dialog = await openReady(user);
    await user.click(within(dialog).getByRole('radio', { name: /В следующий спринт/ }));
    await user.click(submit(dialog));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(requests).toEqual([{ openIssuesTo: 'next_sprint', newSprintName: 'Релиз 1.0' }]);
  });

  it('asks for the backlog when nothing is open', async () => {
    serverHas(boardWith([done]));
    const requests: unknown[] = [];
    server.use(sprintIsCompleted(sprint, (request) => requests.push(request)));
    const { user, onCompleted } = setup();
    await user.click(submit(await openReady(user)));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(requests).toEqual([{ openIssuesTo: 'backlog' }]);
  });

  it('asks for the backlog when the last open issue is done while the dialog is open', async () => {
    serverHas();
    const requests: unknown[] = [];
    server.use(
      sprintDefaultsAre(DEFAULTS),
      sprintIsCompleted(sprint, (request) => requests.push(request)),
    );
    const { user, client, onCompleted } = setup();
    const dialog = await openReady(user);
    await user.click(within(dialog).getByRole('radio', { name: /В новый спринт/ }));
    server.use(http.get(BOARD, () => HttpResponse.json(boardWith([done]))));
    await client.invalidateQueries({ queryKey: issueKeys.board(ORG_ID, 'TKT') });
    await within(dialog).findByText('Незакрытых задач нет');
    await user.click(submit(dialog));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(requests).toEqual([{ openIssuesTo: 'backlog' }]);
  });

  it('reads the board and the backlog again and invalidates the cards and the sprints', async () => {
    const reads: string[] = [];
    let completed = false;
    const read = (name: string, body: BoardResponse | BacklogResponse) => () => {
      if (completed) reads.push(name);
      return HttpResponse.json(body);
    };
    server.use(
      http.get(BOARD, read('board', boardWith([done]))),
      http.get(BACKLOG, read('backlog', backlogWith())),
      sprintIsCompleted(sprint, () => {
        completed = true;
      }),
    );
    // Nothing shows these two, so they stay marked as invalid until a screen reads them.
    const unused = [
      issueKeys.detail(ORG_ID, 'TKT', 'TKT-2'),
      sprintKeys.overview(ORG_ID, 'TKT', '1'),
    ];
    const { user, client, onCompleted } = setup((queryClient) => {
      for (const key of unused) queryClient.setQueryData(key, {});
    });
    await user.click(submit(await openReady(user)));

    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(reads.toSorted()).toEqual(['backlog', 'board']));
    expect(unused.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true]);
  });

  it('closes by Esc without a request', async () => {
    serverHas(boardWith([done]));
    // No handler for the completion: a request would fail the test.
    const { user, onCompleted } = setup();
    await openReady(user);
    await user.keyboard('{Escape}');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it('stays open with the chosen next sprint after a server error', async () => {
    serverHas();
    server.use(sprintDefaultsAre(DEFAULTS), sprintCompletionFails(500));
    const { user, onCompleted } = setup();
    const dialog = await openReady(user);
    const next = within(dialog).getByRole('radio', { name: /В новый спринт/ });
    await user.click(next);
    await user.click(submit(dialog));

    expect(await within(dialog).findByText('Не удалось завершить спринт')).toBeInTheDocument();
    expect(next).toBeChecked();
    expect(submit(dialog)).toBeEnabled();
    expect(onCompleted).not.toHaveBeenCalled();
  });

  it.each(CLOSING_WAYS)(
    'cannot be closed by %s while the completion runs, and closes after it',
    async (_, __, tryWhilePending) => {
      serverHas(boardWith([done]));
      const release = completionIsHeld(200);
      const { user, onCompleted } = setup();
      const dialog = await openReady(user);
      await user.click(submit(dialog));
      await waitFor(() => expect(submit(dialog)).toBeDisabled());
      await tryWhilePending(user, dialog);

      expect(dialog).toBeInTheDocument();
      expect(onCompleted).not.toHaveBeenCalled();
      release();
      await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    },
  );

  it.each(CLOSING_WAYS)(
    'keeps the error of a completion that %s tried to leave, then closes by it',
    async (_, close, tryWhilePending) => {
      serverHas(boardWith([done]));
      const release = completionIsHeld(500);
      const { user, onCompleted } = setup();
      const dialog = await openReady(user);
      await user.click(submit(dialog));
      await waitFor(() => expect(submit(dialog)).toBeDisabled());
      await tryWhilePending(user, dialog);
      release();

      expect(await within(dialog).findByText('Не удалось завершить спринт')).toBeInTheDocument();
      await close(user, dialog);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(onCompleted).not.toHaveBeenCalled();
    },
  );

  it('says that the sprint is already completed and calls onCompleted after 409', async () => {
    serverHas(boardWith([done]));
    server.use(sprintCompletionFails(409, 'SPRINT_NOT_ACTIVE'));
    const { user, client, onCompleted } = setup((queryClient) => {
      queryClient.setQueryData(sprintKeys.overview(ORG_ID, 'TKT', '1'), {});
    });
    await user.click(submit(await openReady(user)));

    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(client.getQueryState(sprintKeys.overview(ORG_ID, 'TKT', '1'))?.isInvalidated).toBe(true);
  });

  it.each([
    ['no sprint', null],
    ['another sprint', makeSprint({ name: 'Спринт 9', status: 'active' })],
  ])('leaves for the sprint page when the fresh board holds %s', async (_, active) => {
    serverHas({ sprint: active, issues: [] });
    const { user, onCompleted } = setup();
    await user.click(screen.getByRole('button', { name: 'Завершить спринт' }));

    expect(await screen.findByText('Спринт уже завершён')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onCompleted).toHaveBeenCalledTimes(1);
  });
});
