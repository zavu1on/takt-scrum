import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { createQueryClient } from '@/app/query-client';
import { sprintKeys } from '@/entities/sprint';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { makeProject, projectDetailIs, projectsAre, projectVisitsAccepted } from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import {
  burndownIs,
  makeBurndown,
  makeSprintHistoryItem,
  makeSprintOverview,
  makeVelocityReport,
  makeVelocitySprint,
  sprintHistoryIs,
  startedSprintsAre,
  startedSprintsFail,
  velocityReportFails,
  velocityReportIs,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });
const REPORTS = '/o/acme/p/TKT/reports';

/** Signs in with one started sprint and the report «четыре спринта». */
function signedIn(report = makeVelocityReport()) {
  const burndown = makeBurndown();
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, { role: 'viewer', scrumRole: null, permissions: ['view'] }),
    projectVisitsAccepted(),
    startedSprintsAre([burndown.sprint]),
    burndownIs(burndown),
    velocityReportIs(report),
  );
}

const open = (path = `${REPORTS}/velocity`) => renderWithProviders(path);

const reportTabs = () => screen.findByRole('navigation', { name: 'Виды отчётов' });
const projectTabs = () => screen.getByRole('navigation', { name: 'Разделы проекта' });
const currentTab = (nav: HTMLElement) =>
  within(nav)
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

const chart = () => screen.findByRole('img', { name: /^Средняя velocity/ });

const slots = (element: HTMLElement, slot: string) => [
  ...element.querySelectorAll<HTMLElement>(`[data-slot="velocity-${slot}"]`),
];

const heightOf = (column: HTMLElement) => Number.parseFloat(column.style.height);

describe('ProjectVelocityPage', () => {
  describe('report tabs', () => {
    it('opens «Velocity» from «Burndown» and marks it and «Отчёты» as current', async () => {
      signedIn();
      const { router } = open(REPORTS);
      expect(currentTab(await reportTabs())).toEqual(['Burndown']);
      await userEvent.click(within(await reportTabs()).getByRole('link', { name: 'Velocity' }));
      expect(
        await screen.findByRole('heading', { level: 3, name: 'Velocity' }),
      ).toBeInTheDocument();
      expect(router.state.location.pathname).toBe(`${REPORTS}/velocity`);
      expect(currentTab(await reportTabs())).toEqual(['Velocity']);
      expect(currentTab(projectTabs())).toEqual(['Отчёты']);
      expect(screen.queryByRole('heading', { name: 'Burndown' })).not.toBeInTheDocument();
    });

    it('opens on «Velocity» by its address, as after a reload', async () => {
      signedIn();
      open();
      expect(
        await screen.findByRole('heading', { level: 3, name: 'Velocity' }),
      ).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Отчёты' })).toBeInTheDocument();
      expect(currentTab(await reportTabs())).toEqual(['Velocity']);
    });

    it('returns to the burndown of the chosen sprint with «Назад»', async () => {
      signedIn();
      const { router } = open(`${REPORTS}?sprint=1`);
      await userEvent.click(within(await reportTabs()).getByRole('link', { name: 'Velocity' }));
      await screen.findByRole('heading', { level: 3, name: 'Velocity' });
      await router.navigate(-1);
      expect(await screen.findByRole('img', { name: /^Burndown «Спринт 1»/ })).toBeInTheDocument();
      expect(router.state.location.search).toBe('?sprint=1');
    });

    it('shows the heading, the three tabs and the burndown to a viewer', async () => {
      signedIn();
      open(REPORTS);
      expect(await screen.findByRole('img', { name: /^Burndown «Спринт 1»/ })).toBeInTheDocument();
      expect(screen.getByRole('heading', { level: 2, name: 'Отчёты' })).toBeInTheDocument();
      expect(
        within(await reportTabs())
          .getAllByRole('link')
          .map((link) => link.textContent),
      ).toEqual(['Burndown', 'Velocity', 'Спринты']);
    });

    it('opens the history from the «Спринты» tab and keeps «Отчёты» current', async () => {
      signedIn();
      server.use(sprintHistoryIs([makeSprintHistoryItem()]));
      const { router } = open(REPORTS);
      await userEvent.click(within(await reportTabs()).getByRole('link', { name: 'Спринты' }));
      expect(await screen.findByRole('list', { name: 'История спринтов' })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints');
      const tabs = await reportTabs();
      expect(currentTab(tabs)).toEqual(['Спринты']);
      expect(currentTab(projectTabs())).toEqual(['Отчёты']);
      expect(
        within(tabs)
          .getAllByRole('link')
          .map((link) => link.getAttribute('href')),
      ).toEqual([REPORTS, `${REPORTS}/velocity`, '/o/acme/p/TKT/sprints']);
    });
  });

  it('shows the average of four sprints as a whole number', async () => {
    signedIn();
    open();
    expect(await screen.findByText('Средняя velocity за 4 спринта: 18 SP')).toBeInTheDocument();
  });

  it('names one sprint of the average in the singular', async () => {
    signedIn({ sprints: [makeVelocitySprint(1, 8, 5)], average: 5 });
    open();
    expect(await screen.findByText('Средняя velocity за 1 спринт: 5 SP')).toBeInTheDocument();
  });

  it('shows a skeleton while the report loads', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/velocity', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const { container } = open();
    await screen.findByRole('heading', { level: 2, name: 'Отчёты' });
    await waitFor(() =>
      expect(
        container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
      ).toBeInTheDocument(),
    );
  });

  it('keeps placeholders for the legend, the explanation and the table while loading', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/velocity', async () => {
        await delay('infinite');
        return HttpResponse.json({});
      }),
    );
    const { container } = open();
    await screen.findByRole('heading', { level: 2, name: 'Отчёты' });
    const busy = await waitFor(() => {
      const element = container.querySelector<HTMLElement>('[aria-busy="true"]');
      expect(element).toBeInTheDocument();
      return element!;
    });
    for (const part of ['legend-skeleton', 'explanation-skeleton', 'table-head-skeleton']) {
      expect(slots(busy, part)).toHaveLength(1);
    }
    expect(slots(busy, 'table-row-skeleton')).toHaveLength(3);
  });

  describe('chart', () => {
    it('draws the pairs from the earliest completed sprint with their values and numbers', async () => {
      signedIn();
      open();
      const image = await chart();
      expect(
        slots(image, 'pair').map((pair) => [
          slots(pair, 'committed')[0]!.textContent,
          slots(pair, 'completed')[0]!.textContent,
        ]),
      ).toEqual([
        ['20', '10'],
        ['20', '20'],
        ['22', '21'],
        ['18', '22'],
      ]);
      expect(slots(image, 'number').map((number) => number.textContent)).toEqual([
        '№ 1',
        '№ 2',
        '№ 3',
        '№ 4',
      ]);
    });

    it('outlines the commit, fills the completed SP and dashes one average line', async () => {
      signedIn();
      open();
      const image = await chart();
      for (const column of slots(image, 'committed')) {
        expect(column).toHaveClass('border-2', 'border-muted-foreground');
        expect(column).not.toHaveClass('bg-primary');
      }
      for (const column of slots(image, 'completed')) expect(column).toHaveClass('bg-primary');
      const lines = slots(image, 'average');
      expect(lines).toHaveLength(1);
      expect(lines[0]).toHaveClass('border-dashed', 'border-foreground');
      // The scale goes from 0 to 22, and the line stands on the unrounded 18.25.
      expect(Number.parseFloat(lines[0]!.style.bottom)).toBeCloseTo((18.25 / 22) * 100);
    });

    it('draws a completed column above the commit when more was done than committed', async () => {
      signedIn();
      open();
      const last = slots(await chart(), 'pair').at(-1)!;
      expect(heightOf(slots(last, 'completed')[0]!)).toBeGreaterThan(
        heightOf(slots(last, 'committed')[0]!),
      );
    });

    it('draws one pair for one completed sprint', async () => {
      signedIn({ sprints: [makeVelocitySprint(1, 8, 5)], average: 5 });
      open();
      const image = await chart();
      expect(slots(image, 'pair')).toHaveLength(1);
      expect(slots(image, 'pair')[0]).toHaveTextContent('85');
      expect(slots(image, 'number').map((number) => number.textContent)).toEqual(['№ 1']);
    });

    it('keeps the values of zero columns without giving them a height or a border', async () => {
      signedIn({ sprints: [makeVelocitySprint(1, 0, 0)], average: 0 });
      open();
      const image = await chart();
      for (const column of [...slots(image, 'committed'), ...slots(image, 'completed')]) {
        expect(column).toHaveTextContent('0');
        expect(heightOf(column)).toBe(0);
        expect(column).not.toHaveClass('border-2');
      }
      expect(Number.parseFloat(slots(image, 'average')[0]!.style.bottom)).toBe(0);
    });

    it('explains the columns in a legend and a text under the chart', async () => {
      signedIn();
      open();
      await chart();
      const legend = screen.getByRole('list', { name: 'Легенда' });
      expect(
        within(legend)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(['Коммит', 'Выполнено', 'Средняя velocity']);
      expect(
        screen.getByText(
          'Коммит считается на старте спринта. Выполнено считается на завершении и включает задачи, добавленные после старта',
        ),
      ).toBeInTheDocument();
    });

    it('describes the chart with the average and the last completed sprint', async () => {
      signedIn();
      open();
      expect(await chart()).toHaveAccessibleName(
        'Средняя velocity за 4 спринта: 18 SP. Последний завершённый «Спринт 4»: коммит 18 SP, выполнено 22 SP',
      );
    });
  });

  describe('table', () => {
    const rows = async () => {
      const table = await screen.findByRole('table', { name: 'Velocity по спринтам' });
      return within(table)
        .getAllByRole('row')
        .map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent));
    };

    it('lists the sprints in the order of the chart', async () => {
      signedIn();
      open();
      expect(await rows()).toEqual([
        ['№', 'Спринт', 'Коммит', 'Выполнено'],
        ['1', 'Спринт 1', '20', '10'],
        ['2', 'Спринт 2', '20', '20'],
        ['3', 'Спринт 3', '22', '21'],
        ['4', 'Спринт 4', '18', '22'],
      ]);
    });

    it('opens the page of the sprint from the keyboard', async () => {
      signedIn();
      // Not `sprintOverviewIs`: its path would also answer `sprints/velocity`.
      const overview = makeSprintOverview();
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/sprints/4', () =>
          HttpResponse.json({
            ...overview,
            sprint: { ...overview.sprint, number: 4, name: 'Спринт 4', status: 'completed' },
            completedPoints: 22,
            progress: null,
          }),
        ),
      );
      const { router } = open();
      const link = await screen.findByRole('link', { name: 'Спринт 4' });
      for (let step = 0; step < 40 && document.activeElement !== link; step += 1) {
        await userEvent.tab();
      }
      expect(link).toHaveFocus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/4'));
    });
  });

  describe('sprints without SP', () => {
    const NOTE_ALL =
      'Velocity считается в SP. В этих спринтах нет выполненных задач с оценкой, поэтому все значения равны 0';
    const notes = () => screen.queryByText(/Velocity считается в SP|Спринтов без SP/);

    it('explains a chart of zeros when no sprint has SP', async () => {
      signedIn({
        sprints: [makeVelocitySprint(1, 0, 0), makeVelocitySprint(2, 0, 0)],
        average: 0,
      });
      open();
      expect(await screen.findByText('Средняя velocity за 2 спринта: 0 SP')).toBeInTheDocument();
      expect(screen.getByText(NOTE_ALL)).toBeInTheDocument();
      expect(slots(await chart(), 'committed').map((column) => column.textContent)).toEqual([
        '0',
        '0',
      ]);
    });

    it('counts the sprints without SP when only some have none', async () => {
      signedIn({
        sprints: [makeVelocitySprint(1, 0, 0), makeVelocitySprint(2, 20, 20)],
        average: 10,
      });
      open();
      expect(await screen.findByText('Средняя velocity за 2 спринта: 10 SP')).toBeInTheDocument();
      expect(
        screen.getByText('Спринтов без SP: 1. В средней они считаются за 0'),
      ).toBeInTheDocument();
      expect(screen.queryByText(NOTE_ALL)).not.toBeInTheDocument();
    });

    it('gives no note for a sprint with a commitment and nothing completed', async () => {
      signedIn({ sprints: [makeVelocitySprint(1, 8, 0)], average: 0 });
      open();
      const image = await chart();
      expect(slots(image, 'pair')[0]).toHaveTextContent('80');
      expect(notes()).not.toBeInTheDocument();
    });
  });

  describe('without a chart', () => {
    const NO_STARTED = 'Отчёты появятся после первого спринта';
    const NO_COMPLETED = 'Velocity появится после первого завершённого спринта';
    const EMPTY = { sprints: [], average: null };
    const expectNoChart = () => {
      expect(screen.queryByRole('heading', { level: 3, name: 'Velocity' })).not.toBeInTheDocument();
      expect(screen.queryByRole('img', { name: /velocity/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    };

    it('says that reports appear after the first sprint when none was started', async () => {
      signedIn(EMPTY);
      server.use(startedSprintsAre([]));
      open();
      expect(await screen.findByText(NO_STARTED)).toBeInTheDocument();
      expect(currentTab(await reportTabs())).toEqual(['Velocity']);
      expect(screen.queryByText(NO_COMPLETED)).not.toBeInTheDocument();
      expectNoChart();
    });

    it('says that velocity appears after the first completed sprint while one is active', async () => {
      signedIn(EMPTY);
      open();
      expect(await screen.findByText(NO_COMPLETED)).toBeInTheDocument();
      expect(within(await reportTabs()).getAllByRole('link')).toHaveLength(3);
      expect(screen.queryByText(NO_STARTED)).not.toBeInTheDocument();
      expectNoChart();
    });

    it('keeps a skeleton until the started sprints of an empty report are known', async () => {
      signedIn(EMPTY);
      server.use(
        http.get('*/api/organizations/:orgId/projects/:key/sprints/started', async () => {
          await delay('infinite');
          return HttpResponse.json({ sprints: [] });
        }),
      );
      const { container, queryClient } = open();
      await reportTabs();
      await waitFor(() =>
        expect(queryClient.getQueriesData({ queryKey: ['sprints'] })).toContainEqual([
          expect.arrayContaining(['velocity']),
          EMPTY,
        ]),
      );
      expect(
        container.querySelector('[aria-busy="true"] [data-slot="skeleton"]'),
      ).toBeInTheDocument();
      expect(screen.queryByText(NO_STARTED)).not.toBeInTheDocument();
      expect(screen.queryByText(NO_COMPLETED)).not.toBeInTheDocument();
    });

    it('shows «Не удалось загрузить velocity», and «Повторить» loads the chart', async () => {
      signedIn();
      server.use(velocityReportFails());
      open();
      expect(await screen.findByText('Не удалось загрузить velocity')).toBeInTheDocument();
      expect(within(await reportTabs()).getAllByRole('link')).toHaveLength(3);
      expectNoChart();
      server.use(velocityReportIs());
      await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
      expect(await chart()).toBeInTheDocument();
      expect(screen.queryByText('Не удалось загрузить velocity')).not.toBeInTheDocument();
    });

    it('shows the same error when the started sprints fail, and «Повторить» asks again', async () => {
      signedIn(EMPTY);
      server.use(startedSprintsFail());
      open();
      expect(await screen.findByText('Не удалось загрузить velocity')).toBeInTheDocument();
      expect(screen.queryByText(NO_STARTED)).not.toBeInTheDocument();
      server.use(startedSprintsAre([makeBurndown().sprint]));
      await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
      expect(await screen.findByText(NO_COMPLETED)).toBeInTheDocument();
      expect(screen.queryByText('Не удалось загрузить velocity')).not.toBeInTheDocument();
    });

    it('retries both requests with one click when both refetches of an empty report fail', async () => {
      signedIn(EMPTY);
      const { queryClient } = open();
      await screen.findByText(NO_COMPLETED);

      server.use(velocityReportFails(), startedSprintsFail());
      await act(() => queryClient.refetchQueries({ queryKey: ['sprints'] }));
      for (const key of [sprintKeys.velocity, sprintKeys.started]) {
        expect(queryClient.getQueryState(key(acme.id, 'TKT'))?.status).toBe('error');
      }
      expect(await screen.findByText('Не удалось загрузить velocity')).toBeInTheDocument();

      server.use(velocityReportIs(EMPTY), startedSprintsAre([makeBurndown().sprint]));
      await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
      expect(await screen.findByText(NO_COMPLETED)).toBeInTheDocument();
      expect(screen.queryByText('Не удалось загрузить velocity')).not.toBeInTheDocument();
    });

    it('asks for the report again each time the tab is opened', async () => {
      signedIn(EMPTY);
      renderWithProviders(`${REPORTS}/velocity`, { queryClient: createQueryClient() });
      expect(await screen.findByText(NO_COMPLETED)).toBeInTheDocument();
      // «Спринт 1» is completed elsewhere with 5 SP.
      server.use(velocityReportIs({ sprints: [makeVelocitySprint(1, 8, 5)], average: 5 }));
      await userEvent.click(within(await reportTabs()).getByRole('link', { name: 'Burndown' }));
      await screen.findByRole('img', { name: /^Burndown/ });
      await userEvent.click(within(await reportTabs()).getByRole('link', { name: 'Velocity' }));
      expect(await screen.findByText('Средняя velocity за 1 спринт: 5 SP')).toBeInTheDocument();
    });
  });
});
