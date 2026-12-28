import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { sprintKeys } from '@/entities/sprint';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import { makeProject, projectDetailIs, projectsAre, projectVisitsAccepted } from '@/test/projects';
import { makeSprint } from '@/test/issues';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import {
  makeSprintHistoryItem,
  makeSprintOverview,
  sprintHistoryFails,
  sprintHistoryIs,
  sprintOverviewIs,
  startedSprintsAre,
  startedSprintsFail,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function signedIn(history = [makeSprintHistoryItem()]) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt),
    projectVisitsAccepted(),
    sprintHistoryIs(history),
  );
}

const activeSprint = makeSprint({ name: 'Спринт 1', number: 1, status: 'active' });

const open = () => renderWithProviders('/o/acme/p/TKT/sprints');

async function rows() {
  const list = await screen.findByRole('list', { name: 'История спринтов' });
  return within(list).getAllByRole('listitem');
}

/** Opens the page of a sprint and comes back, so the history is fetched again. */
async function leaveAndReturn(router: ReturnType<typeof open>['router']) {
  await act(() => router.navigate('/o/acme/p/TKT/sprints/1'));
  await screen.findByRole('link', { name: 'История спринтов' });
  await act(() => router.navigate('/o/acme/p/TKT/sprints'));
}

describe('ProjectSprintHistoryPage', () => {
  it('lists the completed sprints in the order of the server', async () => {
    signedIn([makeSprintHistoryItem({ number: 2 }), makeSprintHistoryItem({ number: 1 })]);
    open();
    expect(await screen.findByRole('heading', { level: 2, name: 'Отчёты' })).toBeInTheDocument();
    const tabs = screen.getByRole('navigation', { name: 'Виды отчётов' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('aria-current')]),
    ).toEqual([
      ['Burndown', null],
      ['Velocity', null],
      ['Спринты', 'page'],
    ]);
    expect(screen.getByRole('heading', { level: 3, name: 'История спринтов' })).toBeInTheDocument();
    const [first, second, ...others] = await rows();
    expect(first).toHaveTextContent('Спринт 2');
    expect(second).toHaveTextContent('Спринт 1');
    expect(others).toEqual([]);
  });

  it('shows the history to a viewer of the project', async () => {
    signedIn();
    server.use(projectDetailIs(tkt, { role: 'viewer', scrumRole: null, permissions: ['view'] }));
    open();
    const [row] = await rows();
    expect(row).toHaveTextContent('Коммит: 8 SP · Выполнено: 5 SP · 63%');
  });

  it('shows the name, dates with the year, goal and summary in a row', async () => {
    signedIn();
    open();
    const [row] = await rows();
    expect(row).toHaveTextContent('Спринт 1');
    expect(row).toHaveTextContent('4–17 янв. 2027 г.');
    expect(row).toHaveTextContent('Запустить онбординг');
    expect(row).toHaveTextContent('Коммит: 8 SP · Выполнено: 5 SP · 63%');
  });

  it('shows both years for a sprint over the turn of the year', async () => {
    signedIn([makeSprintHistoryItem({ startDate: '2026-12-28', endDate: '2027-01-10' })]);
    open();
    const [row] = await rows();
    expect(row).toHaveTextContent('28 дек. 2026 г. – 10 янв. 2027 г.');
  });

  it('shows the final Pulse of each sprint, or that there is none', async () => {
    signedIn([
      makeSprintHistoryItem({ number: 2 }, 5, { score: 76, zone: 'skip' }),
      makeSprintHistoryItem({ number: 1 }),
    ]);
    open();
    const [second, first] = await rows();
    expect(within(second!).getByText('Пульс: 76 из 100 · Сбивка')).toBeInTheDocument();
    expect(within(first!).getByText('Пульс: нет данных')).toBeInTheDocument();
  });

  it.each([
    [5, 8, 'Коммит: 5 SP · Выполнено: 8 SP · 160%'],
    [0, null, 'Коммит: 0 SP · Выполнено: 0 SP · —'],
  ])('sums up a commitment of %i SP with %s completed', async (committed, completed, line) => {
    signedIn([makeSprintHistoryItem({ committedPoints: committed }, completed)]);
    open();
    const [row] = await rows();
    expect(row).toHaveTextContent(line);
  });

  it('says that there are no completed sprints yet', async () => {
    signedIn([]);
    server.use(startedSprintsAre([activeSprint]));
    open();
    expect(await screen.findByText('Завершённых спринтов пока нет')).toBeInTheDocument();
    expect(screen.getByText('Спринт появится здесь после завершения')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'История спринтов' })).not.toBeInTheDocument();
  });

  it('says that reports appear after the first sprint while none is started', async () => {
    signedIn([]);
    server.use(startedSprintsAre([]));
    open();
    expect(await screen.findByText('Отчёты появятся после первого спринта')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Виды отчётов' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'История спринтов' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'История спринтов' })).not.toBeInTheDocument();
    expect(screen.queryByText('Завершённых спринтов пока нет')).not.toBeInTheDocument();
  });

  it('retries the request of the started sprints when it fails on an empty history', async () => {
    signedIn([]);
    server.use(startedSprintsFail());
    open();
    expect(await screen.findByText('Не удалось загрузить историю спринтов')).toBeInTheDocument();
    expect(screen.queryByText('Завершённых спринтов пока нет')).not.toBeInTheDocument();
    server.use(startedSprintsAre([activeSprint]));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Завершённых спринтов пока нет')).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить историю спринтов')).not.toBeInTheDocument();
  });

  it('retries after a failed load', async () => {
    signedIn();
    server.use(sprintHistoryFails(500));
    open();
    expect(await screen.findByText('Не удалось загрузить историю спринтов')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Виды отчётов' })).toBeInTheDocument();
    server.use(sprintHistoryIs([makeSprintHistoryItem()]));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await rows()).toHaveLength(1);
    expect(screen.queryByText('Не удалось загрузить историю спринтов')).not.toBeInTheDocument();
  });

  it('keeps the list and offers a retry when a refetch fails', async () => {
    signedIn();
    server.use(sprintOverviewIs(makeSprintOverview()));
    const { router } = open();
    await rows();

    server.use(sprintHistoryFails(500));
    await leaveAndReturn(router);
    expect(await screen.findByText('Не удалось загрузить историю спринтов')).toBeInTheDocument();
    expect(await rows()).toHaveLength(1);

    server.use(
      sprintHistoryIs([makeSprintHistoryItem({ number: 2 }), makeSprintHistoryItem({ number: 1 })]),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(async () => expect(await rows()).toHaveLength(2));
    expect(screen.queryByText('Не удалось загрузить историю спринтов')).not.toBeInTheDocument();
  });

  it('shows the error instead of the empty state when a refetch fails', async () => {
    signedIn([]);
    server.use(startedSprintsAre([activeSprint]), sprintOverviewIs(makeSprintOverview()));
    const { router } = open();
    await screen.findByText('Завершённых спринтов пока нет');

    server.use(sprintHistoryFails(500));
    await leaveAndReturn(router);
    expect(await screen.findByText('Не удалось загрузить историю спринтов')).toBeInTheDocument();
    expect(screen.queryByText('Завершённых спринтов пока нет')).not.toBeInTheDocument();

    server.use(sprintHistoryIs([makeSprintHistoryItem()]));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await rows()).toHaveLength(1);
    expect(screen.queryByText('Не удалось загрузить историю спринтов')).not.toBeInTheDocument();
  });

  it('retries both requests with one click when both refetches of an empty history fail', async () => {
    signedIn([]);
    server.use(startedSprintsAre([activeSprint]), sprintOverviewIs(makeSprintOverview()));
    const { router, queryClient } = open();
    await screen.findByText('Завершённых спринтов пока нет');

    server.use(sprintHistoryFails(500), startedSprintsFail());
    await leaveAndReturn(router);
    await waitFor(() => {
      for (const key of [sprintKeys.history, sprintKeys.started]) {
        expect(queryClient.getQueryState(key(acme.id, 'TKT'))?.status).toBe('error');
      }
    });
    expect(await screen.findByText('Не удалось загрузить историю спринтов')).toBeInTheDocument();

    server.use(sprintHistoryIs([]), startedSprintsAre([activeSprint]));
    await userEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Завершённых спринтов пока нет')).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить историю спринтов')).not.toBeInTheDocument();
  });

  it('shows a skeleton while the history loads', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints', async () => {
        await delay('infinite');
        return HttpResponse.json({ sprints: [] });
      }),
    );
    const { container } = open();
    await screen.findByRole('heading', { level: 3, name: 'История спринтов' });
    const busy = container.querySelector('[aria-busy="true"]');
    expect(busy).toBeInTheDocument();
    // The name, dates, goal, summary and Pulse of a row keep their place, so the page does not jump.
    for (const row of busy!.children) {
      expect(row.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(5);
    }
    expect(busy!.children).toHaveLength(3);
  });

  it.each([
    ['a click', (link: HTMLElement) => userEvent.click(link)],
    [
      'the Enter key',
      (link: HTMLElement) => {
        link.focus();
        return userEvent.keyboard('{Enter}');
      },
    ],
  ])('opens the page of a sprint by %s', async (_way, activate) => {
    signedIn();
    const { sprint } = makeSprintHistoryItem();
    server.use(sprintOverviewIs(makeSprintOverview({ sprint, completedPoints: 5 })));
    const { router } = open();
    await activate(await screen.findByRole('link', { name: 'Спринт 1' }));
    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
    expect(await screen.findByText('Завершён')).toBeInTheDocument();
    expect(screen.getByText('Коммит: 8 SP · Выполнено: 5 SP')).toBeInTheDocument();
  });
});
