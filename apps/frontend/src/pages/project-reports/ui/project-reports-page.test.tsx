import type { Sprint, SprintBurndownResponse } from '@takt/contracts';
import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { createQueryClient } from '@/app/query-client';
import { startedSprintsQuery } from '@/entities/sprint';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { commentsAre } from '@/test/comments';
import { backlogIs, issueDetailIs, labelsAre, makeIssueDetail } from '@/test/issues';
import {
  makeProject,
  projectDetailIs,
  projectMembersAre,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import {
  BURNDOWN_PATH,
  burndownFails,
  burndownIs,
  holdStartedSprints,
  makeBurndown,
  makeBurndownDays,
  makeScopeChange,
  sprintHistoryIs,
  startedSprintsAre,
  startedSprintsFail,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

type BurndownDays = SprintBurndownResponse['days'];

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function signedIn() {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, { role: 'viewer', scrumRole: null, permissions: ['view'] }),
    projectVisitsAccepted(),
  );
}

const open = (search = '') => renderWithProviders(`/o/acme/p/TKT/reports${search}`);

/** Signs in with one started sprint that has the given burndown. */
function withBurndown(burndown = makeBurndown()) {
  signedIn();
  server.use(startedSprintsAre([burndown.sprint]), burndownIs(burndown));
}

/** The history page is a place to go to and come back from. */
const historyRequest = () => sprintHistoryIs([]);

const sprintNumbered = (number: number, status: 'active' | 'completed') => ({
  ...makeBurndown().sprint,
  id: `6d2e3f63-7b1b-4b4c-8e72-${String(700 + number).padStart(12, '0')}`,
  number,
  name: `Спринт ${number}`,
  status,
});

const burndownNeverAnswers = http.get(BURNDOWN_PATH, async () => {
  await delay('infinite');
  return HttpResponse.json({});
});

/** An active «Спринт 2» after a completed «Спринт 1». */
function withTwoSprints() {
  signedIn();
  const second = makeBurndown({ sprint: sprintNumbered(2, 'active') });
  const first = makeBurndown({ sprint: sprintNumbered(1, 'completed') });
  server.use(startedSprintsAre([second.sprint, first.sprint]), burndownIs(second, first));
  return { first, second };
}

const sprintList = () => screen.findByRole('combobox', { name: 'Спринт' });

async function choose(name: string) {
  await userEvent.click(await sprintList());
  await userEvent.click(await screen.findByRole('option', { name }));
}

const chartOf = async (name: string) =>
  screen.findByRole('img', { name: new RegExp(`^Burndown «${name}»`) });

const chart = () => screen.findByRole('img', { name: /^Burndown/ });

/** Opens the reports of a user who has read the list of started sprints before. */
function openWithCachedList(sprints: Sprint[], search = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(startedSprintsQuery(acme.id, 'TKT').queryKey, { sprints });
  return renderWithProviders(`/o/acme/p/TKT/reports${search}`, { queryClient });
}

const reportsSkeleton = (container: HTMLElement) =>
  container.querySelector('[aria-busy="true"] [data-slot="skeleton"]');

const slots = (element: HTMLElement, slot: string) => [
  ...element.querySelectorAll(`[data-slot="burndown-${slot}"]`),
];

/** The points of a line as `[x, y]` pairs: x in days, y in percent from the top. */
const linePoints = (line: Element) =>
  line
    .getAttribute('points')!
    .split(' ')
    .map((pair) => pair.split(',').map(Number));

describe('ProjectReportsPage', () => {
  it('says that reports appear after the first sprint, without a chart or a sprint list', async () => {
    signedIn();
    server.use(startedSprintsAre([]));
    open();
    expect(await screen.findByText('Отчёты появятся после первого спринта')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Burndown' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Burndown/ })).not.toBeInTheDocument();
  });

  it('shows «Не удалось загрузить отчёты», and «Повторить» loads the reports', async () => {
    signedIn();
    server.use(startedSprintsFail());
    open();
    expect(await screen.findByText('Не удалось загрузить отчёты')).toBeInTheDocument();
    const burndown = makeBurndown();
    server.use(startedSprintsAre([burndown.sprint]), burndownIs(burndown));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await chart()).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить отчёты')).not.toBeInTheDocument();
  });

  it('shows a skeleton while the started sprints load', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/started', async () => {
        await delay('infinite');
        return HttpResponse.json({ sprints: [] });
      }),
    );
    const { container } = open();
    await screen.findByRole('heading', { level: 2, name: 'Отчёты' });
    expect(
      container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
    ).toBeInTheDocument();
  });

  it('describes the chart of an active sprint with the remaining and ideal of today', async () => {
    withBurndown();
    open();
    expect(await chart()).toHaveAccessibleName(
      'Burndown «Спринт 1»: сегодня осталось 21 SP, по идеальной линии на конец дня 8 SP',
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Burndown' })).toBeInTheDocument();
  });

  it('draws the ideal line, the remaining line, a diamond and the days off', async () => {
    withBurndown();
    open();
    const image = await chart();

    // The scale goes from 0 to 23, the biggest remaining value of the week.
    const y = (value: number) => 100 - (value / 23) * 100;
    const [ideal] = slots(image, 'ideal');
    expect(ideal).toHaveClass('[stroke-dasharray:4_4]');
    expect(linePoints(ideal!)).toHaveLength(15);
    expect(linePoints(ideal!)[0]).toEqual([0, y(20)]);
    expect(linePoints(ideal!).at(-1)).toEqual([14, y(0)]);
    const [remaining] = slots(image, 'remaining');
    expect(remaining).not.toHaveClass('[stroke-dasharray:4_4]');
    // The start point at the left edge of 4 January and eight days at their right edges.
    expect(linePoints(remaining!).map(([x]) => x)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(linePoints(remaining!).at(-1)).toEqual([8, y(21)]);
    expect(slots(image, 'point')).toHaveLength(9);
    const diamonds = slots(image, 'diamond');
    expect(diamonds.map((diamond) => diamond.getAttribute('data-date'))).toEqual(['2027-01-07']);
    expect(slots(image, 'off-day')).toHaveLength(4);
  });

  it('names the lines and the marks in a legend under the chart', async () => {
    withBurndown();
    open();
    await chart();
    const legend = screen.getByRole('list', { name: 'Легенда' });
    expect(
      within(legend)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Идеальная линия', 'Остаток', 'Изменение скоупа', 'Нерабочий день']);
  });

  it('puts one diamond into a day with two changes', async () => {
    const change = { ...makeScopeChange(), date: '2027-01-07' };
    withBurndown(makeBurndown({ scopeChanges: [change, { ...change, id: makeScopeChange().id }] }));
    open();
    expect(slots(await chart(), 'diamond')).toHaveLength(1);
  });

  it('shows neither diamonds nor their legend when the scope did not change', async () => {
    withBurndown(makeBurndown({ scopeChanges: [] }));
    open();
    expect(slots(await chart(), 'diamond')).toEqual([]);
    const legend = screen.getByRole('list', { name: 'Легенда' });
    expect(within(legend).queryByText('Изменение скоупа')).not.toBeInTheDocument();
  });

  it('starts the remaining line on the day of a late start', async () => {
    withBurndown(
      makeBurndown({
        start: { date: '2027-01-06', remaining: 20 },
        days: makeBurndownDays([null, null, 20, 15]),
        scopeChanges: [],
      }),
    );
    open();
    const [remaining] = slots(await chart(), 'remaining');
    expect(linePoints(remaining!).map(([x]) => x)).toEqual([2, 3, 4]);
  });

  it('keeps the lines inside the chart when nothing was committed', async () => {
    withBurndown(
      makeBurndown({
        committed: 0,
        start: { date: '2027-01-04', remaining: 0 },
        days: makeBurndownDays([0]).map((day) => ({ ...day, ideal: 0 })) as BurndownDays,
        scopeChanges: [],
      }),
    );
    open();
    const [remaining] = slots(await chart(), 'remaining');
    expect(linePoints(remaining!)).toEqual([
      [0, 100],
      [1, 100],
    ]);
  });

  it('describes the chart of a completed sprint with the values at its completion', async () => {
    withBurndown(
      makeBurndown({
        sprint: { ...makeBurndown().sprint, status: 'completed' },
        today: null,
        // Completed on 14 January with 13 SP left.
        days: makeBurndownDays([20, 15, 15, 18, 23, 21, 21, 21, 18, 16, 13]).map((day) =>
          day.date === '2027-01-14' ? { ...day, ideal: 2 } : day,
        ) as BurndownDays,
      }),
    );
    open();
    expect(await chart()).toHaveAccessibleName(
      'Burndown «Спринт 1»: на завершении осталось 13 SP, по идеальной линии на конец дня 2 SP',
    );
  });

  it.each([
    [1, 0.5, 'сегодня в остатке 1 задача, по идеальной линии на конец дня 0,5 задачи'],
    [3, 2, 'сегодня в остатке 3 задачи, по идеальной линии на конец дня 2 задачи'],
    [5, 17.5, 'сегодня в остатке 5 задач, по идеальной линии на конец дня 17,5 задачи'],
  ])('counts issues in the description: %i left, ideal %d', async (left, ideal, text) => {
    withBurndown(
      makeBurndown({
        unit: 'issues',
        days: makeBurndownDays([left]).map((day) => ({ ...day, ideal })) as BurndownDays,
      }),
    );
    open();
    expect(await chart()).toHaveAccessibleName(`Burndown «Спринт 1»: ${text}`);
  });

  it('rounds a fractional ideal of SP to one digit', async () => {
    withBurndown(
      makeBurndown({
        days: makeBurndownDays([20]).map((day) => ({ ...day, ideal: 17.54 })) as BurndownDays,
      }),
    );
    open();
    expect(await chart()).toHaveAccessibleName(
      'Burndown «Спринт 1»: сегодня осталось 20 SP, по идеальной линии на конец дня 17,5 SP',
    );
  });

  it.each([
    ['2027-01-11', 'today: 3 issues left, ideal line at the end of the day: 1 issue'],
    [null, 'at completion: 3 issues left, ideal line at the end of the day: 1 issue'],
  ])('counts issues in English for a sprint with today = %s', async (today, text) => {
    withBurndown(
      makeBurndown({
        unit: 'issues',
        today,
        days: makeBurndownDays([3]).map((day) => ({ ...day, ideal: 1 })) as BurndownDays,
      }),
    );
    server.use(meAs(makeUser({ locale: 'en' })));
    renderWithProviders('/o/acme/p/TKT/reports', { locale: 'en' });
    expect(await chart()).toHaveAccessibleName(`Burndown of “Спринт 1”, ${text}`);
  });

  it.each([
    ['the active sprint', 'active'],
    ['without an active sprint, the last completed one', 'completed'],
  ] as const)('shows %s by default', async (_case, status) => {
    signedIn();
    // The server puts the active sprint first, then the sprints from the last completed one.
    const second = makeBurndown({ sprint: sprintNumbered(2, status) });
    const first = makeBurndown({ sprint: sprintNumbered(1, 'completed') });
    server.use(startedSprintsAre([second.sprint, first.sprint]), burndownIs(first, second));
    open();
    expect(await chart()).toHaveAccessibleName(/^Burndown «Спринт 2»/);
  });

  it('shows the heading and the burndown to a viewer', async () => {
    withBurndown();
    open();
    expect(await chart()).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Отчёты' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Отчёты' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows a skeleton while the burndown loads', async () => {
    signedIn();
    server.use(startedSprintsAre([makeBurndown().sprint]), burndownNeverAnswers);
    const { container } = open();
    await screen.findByRole('heading', { level: 3, name: 'Burndown' });
    expect(
      container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /^Burndown/ })).not.toBeInTheDocument();
  });

  it('shows the burndown after the first sprint was started elsewhere', async () => {
    signedIn();
    server.use(startedSprintsAre([]), historyRequest());
    const { router } = renderWithProviders('/o/acme/p/TKT/reports', {
      queryClient: createQueryClient(),
    });
    await screen.findByText('Отчёты появятся после первого спринта');

    await act(() => router.navigate('/o/acme/p/TKT/sprints'));
    const burndown = makeBurndown();
    server.use(startedSprintsAre([burndown.sprint]), burndownIs(burndown));
    await userEvent.click(screen.getByRole('link', { name: 'Отчёты' }));
    expect(await chart()).toHaveAccessibleName(/^Burndown «Спринт 1»/);
  });

  it('asks for the burndown again each time the screen is opened', async () => {
    withBurndown(makeBurndown({ days: makeBurndownDays([20]) }));
    server.use(historyRequest());
    const { router } = renderWithProviders('/o/acme/p/TKT/reports', {
      queryClient: createQueryClient(),
    });
    await waitFor(async () => expect(await chart()).toHaveAccessibleName(/осталось 20 SP/));

    await act(() => router.navigate('/o/acme/p/TKT/sprints'));
    // `TKT-1` with 5 SP was moved to Done, so nothing in this cache knows about the new value.
    server.use(burndownIs(makeBurndown({ days: makeBurndownDays([15]) })));
    await userEvent.click(screen.getByRole('link', { name: 'Отчёты' }));
    await waitFor(async () => expect(await chart()).toHaveAccessibleName(/осталось 15 SP/));
  });

  it('writes the chosen sprint into the address, where a reload reads it', async () => {
    withTwoSprints();
    const view = open();
    await chartOf('Спринт 2');
    expect(await sprintList()).toHaveTextContent('Спринт 2');

    await choose('Спринт 1');
    expect(view.router.state.location.search).toBe('?sprint=1');
    await chartOf('Спринт 1');

    view.unmount();
    open(view.router.state.location.search);
    await chartOf('Спринт 1');
    expect(await sprintList()).toHaveTextContent('Спринт 1');
  });

  it('returns to the sprint before with «Назад»', async () => {
    withTwoSprints();
    const { router } = open();
    await chartOf('Спринт 2');
    await choose('Спринт 1');
    await chartOf('Спринт 1');

    await act(() => router.navigate(-1));
    await chartOf('Спринт 2');
    expect(router.state.location.search).toBe('');
    expect(await sprintList()).toHaveTextContent('Спринт 2');
  });

  it('shows a skeleton and not the chart of the sprint before while another one loads', async () => {
    withTwoSprints();
    const { container } = open();
    await chartOf('Спринт 2');
    let asked = false;
    server.use(
      http.get(BURNDOWN_PATH, async () => {
        asked = true;
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    await choose('Спринт 1');
    // The test must not end before its request is sent, or the next test would receive it.
    await waitFor(() => expect(asked).toBe(true));
    expect(screen.queryByRole('img', { name: /^Burndown/ })).not.toBeInTheDocument();
    expect(
      container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
    ).toBeInTheDocument();
  });

  it.each(['2', '9', 'abc', '01', ''])(
    'says «Спринт не найден» for ?sprint=%s and still lets one choose',
    async (param) => {
      signedIn();
      // Sprint 2 is planned, so it is not among the started ones. No burndown handler answers
      // here, and a request without one would fail the run.
      const first = makeBurndown({ sprint: sprintNumbered(1, 'completed') });
      const requested: string[] = [];
      server.use(
        startedSprintsAre([first.sprint]),
        http.get(BURNDOWN_PATH, ({ params }) => {
          requested.push(String(params.sprintNumber));
          return HttpResponse.json(first);
        }),
      );
      const { router } = open(`?sprint=${param}`);
      expect(await screen.findByText('Спринт не найден')).toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /^Burndown/ })).not.toBeInTheDocument();
      expect(requested).toEqual([]);

      await choose('Спринт 1');
      expect(router.state.location.search).toBe('?sprint=1');
      await chartOf('Спринт 1');
      expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();
    },
  );

  it('explains that a sprint over 366 days has no burndown, without «Повторить»', async () => {
    signedIn();
    server.use(startedSprintsAre([makeBurndown().sprint]), burndownFails(409, 'SPRINT_TOO_LONG'));
    open();
    expect(
      await screen.findByText('Burndown не строится для спринта длиннее 366 дней'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить burndown')).not.toBeInTheDocument();
    expect(await sprintList()).toBeEnabled();
  });

  it('shows «Не удалось загрузить burndown», and «Повторить» loads the chart', async () => {
    signedIn();
    const burndown = makeBurndown();
    server.use(startedSprintsAre([burndown.sprint]), burndownFails());
    open();
    expect(await screen.findByText('Не удалось загрузить burndown')).toBeInTheDocument();
    expect(await sprintList()).toBeEnabled();

    server.use(burndownIs(burndown));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await chart()).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить burndown')).not.toBeInTheDocument();
  });

  it('keeps the chart and offers a retry when a refetch fails', async () => {
    withBurndown();
    server.use(historyRequest());
    const { router } = open();
    await chart();

    await act(() => router.navigate('/o/acme/p/TKT/sprints'));
    server.use(burndownFails());
    await userEvent.click(screen.getByRole('link', { name: 'Отчёты' }));
    expect(await screen.findByText('Не удалось загрузить burndown')).toBeInTheDocument();
    expect(await chart()).toBeInTheDocument();
  });

  describe('with a cached list of started sprints', () => {
    /** «Спринт 2» was started after the list with «Спринт 1» was read. */
    function withNewSecondSprint() {
      signedIn();
      const first = makeBurndown({ sprint: sprintNumbered(1, 'completed') });
      const second = makeBurndown({ sprint: sprintNumbered(2, 'active') });
      server.use(burndownIs(second, first));
      return { first, second };
    }

    it('shows a skeleton until the new list has the chosen sprint', async () => {
      const { first, second } = withNewSecondSprint();
      const list = holdStartedSprints();
      server.use(list.handler, startedSprintsAre([second.sprint, first.sprint]));
      const { container } = openWithCachedList([first.sprint], '?sprint=2');

      await waitFor(() => expect(list.asked).toBe(true));
      expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();
      expect(reportsSkeleton(container)).toBeInTheDocument();
      list.release();
      await chartOf('Спринт 2');
    });

    it('shows a skeleton and not the empty text until the first sprint arrives', async () => {
      withBurndown();
      const list = holdStartedSprints();
      server.use(list.handler);
      const { container } = openWithCachedList([]);

      await waitFor(() => expect(list.asked).toBe(true));
      expect(screen.queryByText('Отчёты появятся после первого спринта')).not.toBeInTheDocument();
      expect(reportsSkeleton(container)).toBeInTheDocument();
      list.release();
      await chartOf('Спринт 1');
    });

    it('shows only the load error when the chosen sprint cannot be checked, and retries', async () => {
      const { first, second } = withNewSecondSprint();
      server.use(startedSprintsFail());
      const { container } = openWithCachedList([first.sprint], '?sprint=2');

      expect(await screen.findByText('Не удалось загрузить отчёты')).toBeInTheDocument();
      expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();

      const list = holdStartedSprints();
      server.use(list.handler, startedSprintsAre([second.sprint, first.sprint]));
      await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
      await waitFor(() => expect(list.asked).toBe(true));
      expect(screen.queryByText('Не удалось загрузить отчёты')).not.toBeInTheDocument();
      expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();
      expect(reportsSkeleton(container)).toBeInTheDocument();
      list.release();
      await chartOf('Спринт 2');
    });

    it('says «Спринт не найден» only after the new list has no such sprint', async () => {
      const { first, second } = withNewSecondSprint();
      const list = holdStartedSprints();
      server.use(list.handler, startedSprintsAre([second.sprint, first.sprint]));
      const { container } = openWithCachedList([first.sprint], '?sprint=9');

      await waitFor(() => expect(list.asked).toBe(true));
      expect(screen.queryByText('Спринт не найден')).not.toBeInTheDocument();
      expect(reportsSkeleton(container)).toBeInTheDocument();
      list.release();
      expect(await screen.findByText('Спринт не найден')).toBeInTheDocument();
      expect(await sprintList()).toBeEnabled();
    });

    it('shows only the load error when an empty list cannot be read again', async () => {
      signedIn();
      server.use(startedSprintsFail());
      openWithCachedList([]);

      expect(await screen.findByText('Не удалось загрузить отчёты')).toBeInTheDocument();
      expect(screen.queryByText('Отчёты появятся после первого спринта')).not.toBeInTheDocument();
    });
  });

  describe('scope changes', () => {
    const change = (
      date: string,
      key: string,
      entry: Partial<ReturnType<typeof makeScopeChange>>,
    ) => ({
      ...makeScopeChange({
        issue: { key, title: `Задача ${key}`, deleted: false },
        occurredAt: `${date}T09:00:00.000Z`,
        ...entry,
      }),
      date,
    });
    const week = () => [
      change('2027-01-07', 'TKT-4', { kind: 'added', pointsAfter: 3 }),
      change('2027-01-08', 'TKT-2', { kind: 'estimate_changed', pointsBefore: 2, pointsAfter: 5 }),
      change('2027-01-08', 'TKT-1', { kind: 'removed', pointsBefore: 5, pointsAfter: null }),
    ];
    const section = () => screen.findByRole('region', { name: 'Изменения скоупа' });
    const entriesOf = (list: HTMLElement) => within(list).getAllByRole('listitem');

    it('lists the changes under their days, from the oldest', async () => {
      withBurndown(makeBurndown({ scopeChanges: week() }));
      open();
      const changes = await section();
      expect(
        within(changes)
          .getAllByRole('heading', { level: 5 })
          .map((heading) => heading.textContent),
      ).toEqual(['7 янв.', '8 янв.']);
      const [added] = entriesOf(within(changes).getByRole('list', { name: '7 янв.' }));
      expect(added).toHaveTextContent('TKT-4Задача TKT-4');
      expect(added).toHaveTextContent('Добавлена, 3 SP');
      expect(added).toHaveTextContent('Анна');
      expect(added!.querySelector('time')).toHaveAttribute('datetime', '2027-01-07T09:00:00.000Z');
      const [estimated, removed] = entriesOf(within(changes).getByRole('list', { name: '8 янв.' }));
      expect(estimated).toHaveTextContent('TKT-2');
      expect(estimated).toHaveTextContent('Оценка: 2 → 5 SP');
      expect(removed).toHaveTextContent('TKT-1');
      expect(removed).toHaveTextContent('Убрана, 5 SP');
    });

    it('groups an entry by the day of the organization, not by its time', async () => {
      // 23:30 in the zone of the reader, but already 8 January in the organization.
      const occurredAt = new Date(2027, 0, 7, 23, 30).toISOString();
      withBurndown(makeBurndown({ scopeChanges: [change('2027-01-08', 'TKT-4', { occurredAt })] }));
      open();
      const list = await screen.findByRole('list', { name: '8 янв.' });
      expect(list.querySelector('li time')).toHaveTextContent('7 янв. 2027');
    });

    it('names a deleted issue without a link', async () => {
      withBurndown(
        makeBurndown({
          scopeChanges: [
            change('2027-01-07', 'TKT-4', {
              kind: 'removed',
              issue: { key: 'TKT-4', title: 'Экспорт', deleted: true },
              pointsBefore: 3,
            }),
          ],
        }),
      );
      open();
      const changes = await section();
      expect(within(changes).getByText('TKT-4')).toBeInTheDocument();
      expect(within(changes).getByText('Экспорт')).toBeInTheDocument();
      expect(within(changes).queryByRole('link')).not.toBeInTheDocument();
    });

    it('opens the card of an issue from the keyboard', async () => {
      withBurndown(makeBurndown({ scopeChanges: week() }));
      server.use(
        backlogIs([]),
        labelsAre([]),
        projectMembersAre([]),
        issueDetailIs(makeIssueDetail({ key: 'TKT-4', title: 'Задача TKT-4' })),
        commentsAre([]),
      );
      const { router } = open();
      const link = within(await section()).getByRole('link', { name: 'TKT-4' });
      for (let step = 0; step < 50 && document.activeElement !== link; step += 1) {
        await userEvent.tab();
      }
      expect(link).toHaveFocus();
      await userEvent.keyboard('{Enter}');
      const card = await screen.findByRole('dialog', { name: /TKT-4/ });
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-4');
      expect(
        await within(card).findByRole('heading', { level: 2, name: 'Задача TKT-4' }),
      ).toBeInTheDocument();
    });

    it('says that the scope did not change', async () => {
      withBurndown(makeBurndown({ scopeChanges: [] }));
      open();
      const changes = await section();
      expect(within(changes).getByText('Скоуп не менялся')).toBeInTheDocument();
      expect(within(changes).queryByRole('list')).not.toBeInTheDocument();
    });
  });
  describe('by day', () => {
    const toggle = () => screen.findByRole('button', { name: 'Показать по дням' });
    const table = () => screen.getByRole('table', { name: 'Burndown по дням' });
    const openTable = async () => {
      await userEvent.click(await toggle());
      return table();
    };
    const rows = (element: HTMLElement) =>
      within(element)
        .getAllByRole('row')
        .map((row) => [...row.children].map((cell) => cell.textContent));

    it('lists the start and the days up to the last one with remaining', async () => {
      withBurndown();
      open();
      expect(rows(await openTable())).toEqual([
        ['День', 'Идеал', 'Остаток'],
        ['Старт', '20', '20'],
        ['4 янв.', '18', '20'],
        ['5 янв.', '16', '15'],
        ['6 янв.', '14', '15'],
        ['7 янв.', '12', '18'],
        ['8 янв.', '10', '23'],
        ['9 янв.нерабочий день', '10', '21'],
        ['10 янв.нерабочий день', '10', '21'],
        ['11 янв.сегодня', '8', '21'],
      ]);
    });

    it('marks the days before a late start and takes the ideal at its beginning', async () => {
      // Opened on 6 January, the day the sprint was started.
      withBurndown(
        makeBurndown({
          start: { date: '2027-01-06', remaining: 20 },
          today: '2027-01-06',
          days: makeBurndownDays([null, null, 20]),
          scopeChanges: [],
        }),
      );
      open();
      expect(rows(await openTable()).slice(1)).toEqual([
        ['4 янв.', '18', 'нет данных'],
        ['5 янв.', '16', 'нет данных'],
        ['Старт', '16', '20'],
        ['6 янв.сегодня', '14', '20'],
      ]);
    });

    it.each([
      ['ru', 'Показать по дням', 'Burndown по дням', '17,5'],
      ['en', 'Show by day', 'Burndown by day', '17.5'],
    ] as const)('writes a fractional ideal in %s', async (locale, button, name, ideal) => {
      withBurndown(
        makeBurndown({
          days: makeBurndownDays([20]).map((day) => ({ ...day, ideal: 17.5 })) as BurndownDays,
        }),
      );
      server.use(meAs(makeUser({ locale })));
      renderWithProviders('/o/acme/p/TKT/reports', { locale });
      await userEvent.click(await screen.findByRole('button', { name: button }));
      const day = within(screen.getByRole('table', { name })).getAllByRole('row')[2]!;
      expect(within(day).getByRole('cell', { name: ideal })).toBeInTheDocument();
    });

    it('is closed at first, and the button opens and closes the table', async () => {
      withBurndown();
      open();
      const button = await toggle();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(button).toHaveAttribute('aria-expanded', 'false');

      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'true');
      expect(table()).toBeInTheDocument();

      await userEvent.click(button);
      expect(button).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    });
  });
  describe('estimate notes', () => {
    const NOT_ESTIMATED = 'Задачи не оценены, поэтому burndown построен по числу задач';
    const NO_ISSUES_LEFT = 'В спринте не осталось задач, поэтому burndown построен по числу задач';
    const unestimated = () => screen.queryByText(/^Задач без оценки/);

    it('says that a sprint without estimates is counted by issues', async () => {
      withBurndown(
        makeBurndown({
          unit: 'issues',
          committed: 3,
          unestimatedIssues: 3,
          start: { date: '2027-01-04', remaining: 3 },
          days: makeBurndownDays([3]).map((day) => ({ ...day, ideal: 2 })) as BurndownDays,
        }),
      );
      open();
      expect(await chart()).toHaveAccessibleName(
        'Burndown «Спринт 1»: сегодня в остатке 3 задачи, по идеальной линии на конец дня 2 задачи',
      );
      expect(screen.getByText(NOT_ESTIMATED)).toBeInTheDocument();
      expect(unestimated()).not.toBeInTheDocument();
    });

    it('does not call the issues of an empty sprint unestimated', async () => {
      withBurndown(
        makeBurndown({
          unit: 'issues',
          committed: 0,
          unestimatedIssues: 0,
          start: { date: '2027-01-04', remaining: 0 },
          days: makeBurndownDays([0]).map((day) => ({ ...day, ideal: 0 })) as BurndownDays,
          scopeChanges: [],
        }),
      );
      open();
      await chart();
      expect(screen.queryByText(NOT_ESTIMATED)).not.toBeInTheDocument();
      expect(unestimated()).not.toBeInTheDocument();
      expect(screen.getByText(NO_ISSUES_LEFT)).toBeInTheDocument();
    });

    it('explains the count of issues after all issues have left the sprint', async () => {
      withBurndown(
        makeBurndown({
          unit: 'issues',
          committed: 3,
          unestimatedIssues: 0,
          start: { date: '2027-01-04', remaining: 3 },
          days: makeBurndownDays([3, 1, 0]),
        }),
      );
      open();
      expect(await screen.findByText(NO_ISSUES_LEFT)).toBeInTheDocument();
      expect(screen.queryByText(NOT_ESTIMATED)).not.toBeInTheDocument();
    });

    it('writes no note when every issue of a sprint in SP is estimated', async () => {
      withBurndown(makeBurndown({ unit: 'points', unestimatedIssues: 0 }));
      open();
      await chart();
      expect(screen.queryByText(NOT_ESTIMATED)).not.toBeInTheDocument();
      expect(screen.queryByText(NO_ISSUES_LEFT)).not.toBeInTheDocument();
      expect(unestimated()).not.toBeInTheDocument();
    });

    it('counts the issues without an estimate as 0 SP', async () => {
      withBurndown(makeBurndown({ unestimatedIssues: 1 }));
      open();
      expect(
        await screen.findByText('Задач без оценки: 1. В остатке они считаются за 0 SP'),
      ).toBeInTheDocument();
      expect(screen.queryByText(NOT_ESTIMATED)).not.toBeInTheDocument();
    });

    it.each([
      ['issues', 2, 'Issues are not estimated, so the burndown counts issues'],
      ['issues', 0, 'No issues are left in the sprint, so the burndown counts issues'],
      ['points', 2, 'Issues without an estimate: 2. They count as 0 SP in the remaining work'],
    ] as const)(
      'writes the note in English for %s with %i unestimated',
      async (unit, count, note) => {
        withBurndown(makeBurndown({ unit, unestimatedIssues: count }));
        server.use(meAs(makeUser({ locale: 'en' })));
        renderWithProviders('/o/acme/p/TKT/reports', { locale: 'en' });
        expect(await screen.findByText(note)).toBeInTheDocument();
      },
    );
  });
});
