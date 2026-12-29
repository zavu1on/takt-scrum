import { QueryClient } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import type { ProjectAccess, SprintReplayResponse } from '@takt/contracts';
import { sprintOverviewQuery } from '@/entities/sprint';
import {
  makeOrganizationDetail,
  makeOrganizationItem,
  organizationDetailIs,
  organizationsAre,
  visitsAccepted,
} from '@/test/organizations';
import {
  LEAD_ACCESS,
  makeProject,
  projectDetailIs,
  projectsAre,
  projectVisitsAccepted,
} from '@/test/projects';
import { renderWithProviders } from '@/test/render';
import { server } from '@/test/server';
import {
  makeSprintReplay,
  retroCardIsAdded,
  sprintReplayFails,
  sprintReplayIs,
} from '@/test/retro';
import { backlogIs } from '@/test/issues';
import {
  makeScopeChange,
  makeSprintOverview,
  sprintOverviewFails,
  sprintOverviewIs,
} from '@/test/sprints';
import { makeUser, meAs } from '@/test/users';

const acme = makeOrganizationItem({ name: 'Acme', slug: 'acme' });
const tkt = makeProject({ key: 'TKT', name: 'Takt' });

function signedIn(access: ProjectAccess = LEAD_ACCESS) {
  server.use(
    meAs(makeUser()),
    organizationsAre([acme]),
    visitsAccepted(),
    organizationDetailIs(makeOrganizationDetail(acme)),
    projectsAre([tkt]),
    projectDetailIs(tkt, access),
    projectVisitsAccepted(),
  );
}

const open = () => renderWithProviders('/o/acme/p/TKT/sprints/1/retro');

const replayButton = () => screen.findByRole('button', { name: 'Sprint Replay' });
const replay = () => screen.getByRole('region', { name: 'Sprint Replay' });

/** A completed «Спринт 1» with this commitment and these completed points. */
function completed(committedPoints: number, completedPoints: number) {
  const overview = makeSprintOverview({ completedPoints, progress: null });
  return {
    ...overview,
    sprint: { ...overview.sprint, status: 'completed' as const, committedPoints },
  };
}

const OVERVIEW_PATH = '*/api/organizations/:orgId/projects/:key/sprints/:number';

const logEntry = (key: string) =>
  makeScopeChange({ issue: { key, title: `Задача ${key}`, deleted: false } });

/** Opens the retro while the cache still holds the overview of the time the sprint was active. */
function openAfterActiveSprint() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const overview = makeSprintOverview({ scopeChanges: [logEntry('TKT-9')] });
  queryClient.setQueryData(sprintOverviewQuery(acme.id, 'TKT', '1').queryKey, {
    ...overview,
    sprint: { ...overview.sprint, committedPoints: 10 },
  });
  return renderWithProviders('/o/acme/p/TKT/sprints/1/retro', { queryClient });
}

/** «Спринт 1» completed on 11 January: no score on the 7th, the days after the 11th are empty. */
const CARDIOGRAM: NonNullable<SprintReplayResponse['cardiogram']> = {
  days: [
    { date: '2027-01-04', score: 100, zone: 'steady' },
    { date: '2027-01-05', score: 92, zone: 'steady' },
    { date: '2027-01-06', score: 84, zone: 'steady' },
    { date: '2027-01-07', score: null, zone: null },
    { date: '2027-01-08', score: 72, zone: 'skip' },
    { date: '2027-01-11', score: 76, zone: 'skip' },
    { date: '2027-01-12', score: null, zone: null },
    { date: '2027-01-13', score: null, zone: null },
    { date: '2027-01-14', score: null, zone: null },
    { date: '2027-01-15', score: null, zone: null },
  ],
};

let current: ReturnType<typeof open> | undefined;

/** Opens the retro with this replay and waits until its facts are on the screen. */
async function openFacts(replayResponse: Partial<SprintReplayResponse>) {
  signedIn();
  server.use(sprintReplayIs(makeSprintReplay({ completedOn: '2027-01-11', ...replayResponse })));
  current = open();
  await screen.findByRole('heading', { level: 4, name: 'Кардиограмма' });
}

/** Opens the retro of a sprint whose log holds `count` entries, from the newest `TKT-1`. */
async function openLog(count: number) {
  signedIn();
  const scopeChanges = Array.from({ length: count }, (_, index) =>
    makeScopeChange({
      issue: { key: `TKT-${index + 1}`, title: `Задача ${index + 1}`, deleted: false },
    }),
  );
  server.use(sprintOverviewIs({ ...completed(10, 5), scopeChanges }));
  open();
  await screen.findByText('Коммит: 10 SP · Выполнено: 5 SP · 50%');
  return within(replay()).getByRole('region', { name: 'Изменения скоупа' });
}

const entries = (log: HTMLElement) =>
  within(log)
    .queryAllByRole('link')
    .map((link) => link.textContent);

describe('ProjectRetroPage: Sprint Replay', () => {
  it('stands expanded above the board and collapses from the keyboard', async () => {
    signedIn();
    open();
    const button = await replayButton();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    const board = screen.getByRole('region', { name: 'Что было хорошо' });
    expect(replay().compareDocumentPosition(board)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const content = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(content.querySelector('[inert]')).toBeNull();

    while (document.activeElement !== button) await userEvent.tab();
    await userEvent.keyboard('{Enter}');

    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveFocus();
    expect(content.querySelector('[inert]')).not.toBeNull();
    await userEvent.type(
      within(screen.getByRole('region', { name: 'Что мешало' })).getByRole('textbox'),
      'Доска работает',
    );
    expect(screen.getByDisplayValue('Доска работает')).toBeInTheDocument();
  });

  it('shows the result of the sprint and leads to its report', async () => {
    signedIn();
    server.use(sprintOverviewIs(completed(10, 5)), backlogIs([]));
    const { router } = open();

    expect(await screen.findByText('Коммит: 10 SP · Выполнено: 5 SP · 50%')).toBeInTheDocument();
    await userEvent.click(within(replay()).getByRole('link', { name: 'Отчёт по спринту' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/sprints/1');
  });

  it('has a dash instead of the percent when nothing was committed', async () => {
    signedIn();
    server.use(sprintOverviewIs(completed(0, 0)));
    open();

    expect(await screen.findByText('Коммит: 0 SP · Выполнено: 0 SP · —')).toBeInTheDocument();
  });

  it('shows its loading state while the board already takes cards', async () => {
    signedIn();
    server.use(
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:number/retro/replay', () =>
        delay('infinite'),
      ),
      http.get('*/api/organizations/:orgId/projects/:key/sprints/:number', () => delay('infinite')),
      retroCardIsAdded(),
    );
    open();
    await replayButton();
    expect(replay().querySelector('[aria-busy="true"]')).toBeInTheDocument();

    const column = screen.getByRole('region', { name: 'Что мешало' });
    await userEvent.type(within(column).getByRole('textbox'), 'Долгие сборки');
    await userEvent.click(within(column).getByRole('button', { name: 'Добавить' }));

    expect(await within(column).findByRole('listitem')).toHaveTextContent('Долгие сборки');
  });

  it('keeps the result of the sprint when the facts fail, and loads them on a retry', async () => {
    signedIn();
    server.use(sprintOverviewIs(completed(10, 5)), sprintReplayFails());
    open();

    expect(await screen.findByText('Не удалось загрузить факты о спринте')).toBeInTheDocument();
    expect(screen.getByText('Коммит: 10 SP · Выполнено: 5 SP · 50%')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Что мешало' })).toBeInTheDocument();
    expect(within(replay()).getByRole('region', { name: 'Изменения скоупа' })).toBeInTheDocument();
    const facts = ['Кардиограмма', 'Уверенность по дням', 'Застой', 'Блокировки'];
    for (const name of facts) {
      expect(within(replay()).queryByRole('heading', { name })).not.toBeInTheDocument();
    }

    server.use(sprintReplayIs());
    await userEvent.click(within(replay()).getByRole('button', { name: 'Повторить' }));

    await waitFor(() =>
      expect(screen.queryByText('Не удалось загрузить факты о спринте')).not.toBeInTheDocument(),
    );
    await waitFor(() => expect(replay().querySelector('[aria-busy="true"]')).toBeNull());
    for (const name of facts) {
      expect(within(replay()).getByRole('heading', { name })).toBeInTheDocument();
    }
  });

  it('says that the results of the sprint failed and loads them on a retry', async () => {
    signedIn();
    server.use(sprintOverviewFails());
    open();

    expect(await screen.findByText('Не удалось загрузить итоги спринта')).toBeInTheDocument();
    expect(screen.queryByText(/Коммит:/)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Что мешало' })).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить факты о спринте')).not.toBeInTheDocument();
    for (const name of ['Кардиограмма', 'Уверенность по дням', 'Застой', 'Блокировки']) {
      expect(await within(replay()).findByRole('heading', { name })).toBeInTheDocument();
    }
    expect(
      within(replay()).queryByRole('heading', { name: 'Изменения скоупа' }),
    ).not.toBeInTheDocument();

    server.use(sprintOverviewIs(completed(10, 5)));
    await userEvent.click(within(replay()).getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Коммит: 10 SP · Выполнено: 5 SP · 50%')).toBeInTheDocument();
    expect(screen.queryByText('Не удалось загрузить итоги спринта')).not.toBeInTheDocument();
  });

  it('keeps the loaded section after a failed background refresh', async () => {
    signedIn();
    server.use(sprintOverviewIs(completed(10, 5)));
    const { queryClient } = open();
    await screen.findByText('Коммит: 10 SP · Выполнено: 5 SP · 50%');
    await waitFor(() => expect(replay().querySelector('[aria-busy="true"]')).toBeNull());

    server.use(sprintOverviewFails(), sprintReplayFails());
    await queryClient.refetchQueries();

    expect(screen.getByText('Коммит: 10 SP · Выполнено: 5 SP · 50%')).toBeInTheDocument();
    expect(within(replay()).queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(replay().querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('does not take the cached answer of the active sprint for the result', async () => {
    signedIn();
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => (answer = resolve));
    server.use(
      http.get(OVERVIEW_PATH, async () => {
        await answered;
        return HttpResponse.json({ ...completed(10, 5), scopeChanges: [logEntry('TKT-2')] });
      }),
    );
    openAfterActiveSprint();
    await screen.findByRole('heading', { level: 4, name: 'Кардиограмма' });

    expect(screen.queryByText(/Выполнено/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'TKT-9' })).not.toBeInTheDocument();
    // The places of the result and of the scope log.
    expect(replay().querySelectorAll('[aria-busy="true"]')).toHaveLength(2);

    answer();

    expect(await screen.findByText('Коммит: 10 SP · Выполнено: 5 SP · 50%')).toBeInTheDocument();
    const log = within(replay()).getByRole('region', { name: 'Изменения скоупа' });
    expect(entries(log)).toEqual(['TKT-2']);
    expect(replay().querySelector('[aria-busy="true"]')).toBeNull();
  });

  it('says that the results failed when the answer of the active sprint cannot be refreshed', async () => {
    signedIn();
    server.use(sprintOverviewFails());
    openAfterActiveSprint();

    expect(await screen.findByText('Не удалось загрузить итоги спринта')).toBeInTheDocument();
    await screen.findByRole('heading', { level: 4, name: 'Кардиограмма' });
    expect(screen.queryByText(/Выполнено/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'TKT-9' })).not.toBeInTheDocument();
    expect(
      within(replay()).queryByRole('heading', { name: 'Изменения скоупа' }),
    ).not.toBeInTheDocument();
    expect(replay().querySelector('[aria-busy="true"]')).toBeNull();

    server.use(sprintOverviewIs({ ...completed(10, 5), scopeChanges: [logEntry('TKT-2')] }));
    await userEvent.click(within(replay()).getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByText('Коммит: 10 SP · Выполнено: 5 SP · 50%')).toBeInTheDocument();
    const log = within(replay()).getByRole('region', { name: 'Изменения скоупа' });
    expect(entries(log)).toEqual(['TKT-2']);
    expect(screen.queryByText('Не удалось загрузить итоги спринта')).not.toBeInTheDocument();
  });

  it('is expanded again when the page is opened anew', async () => {
    signedIn();
    const first = open();
    await userEvent.click(await replayButton());
    expect(await replayButton()).toHaveAttribute('aria-expanded', 'false');

    first.unmount();
    open();

    expect(await replayButton()).toHaveAttribute('aria-expanded', 'true');
  });

  it('draws the cardiogram of the completed sprint with its gap and without the light', async () => {
    await openFacts({ cardiogram: CARDIOGRAM });

    const chart = within(replay()).getByRole('img');
    expect(chart).toHaveAccessibleName('Кардиограмма: индекс по дням спринта, на финише 76 из 100');
    expect(chart.querySelectorAll('[data-slot="cardiogram-point"]')).toHaveLength(5);
    expect(chart.querySelectorAll('[data-slot="cardiogram-line"]')).toHaveLength(2);
    expect(chart.querySelector('[data-slot="cardiogram-sweep"]')).toBeNull();
    // Ten days share the width, so the days after the completion stay empty.
    expect(chart.querySelector('svg')).toHaveAttribute('viewBox', '0 0 10 100');
  });

  it('says in the description that the completion day has no score', async () => {
    const days = CARDIOGRAM.days.map((day) =>
      day.date === '2027-01-11' ? { ...day, score: null, zone: null } : day,
    );
    await openFacts({ cardiogram: { days } });

    expect(within(replay()).getByRole('img')).toHaveAccessibleName(
      'Кардиограмма: индекс по дням спринта, на финише нет данных',
    );
  });

  it('opens the table of the days up to the completion day', async () => {
    await openFacts({ cardiogram: CARDIOGRAM });

    await userEvent.click(within(replay()).getByRole('button', { name: 'Показать по дням' }));

    const table = within(replay()).getByRole('table', { name: 'Индекс по дням' });
    const [, ...rows] = within(table).getAllByRole('row');
    expect(rows).toHaveLength(6);
    expect(rows[3]).toHaveTextContent('7 янв.нет данных');
    expect(rows[4]).toHaveTextContent('8 янв.72Сбивка');
    expect(rows[5]).toHaveTextContent('11 янв.день завершения76Сбивка');
    expect(table).not.toHaveTextContent('сегодня');
  });

  it('says that there is no data when no day has a score', async () => {
    await openFacts({ cardiogram: null });

    const section = within(replay()).getByRole('region', { name: 'Кардиограмма' });
    expect(within(section).getByText('нет данных')).toBeInTheDocument();
    expect(within(section).queryByRole('img')).not.toBeInTheDocument();
    expect(
      within(section).queryByRole('button', { name: 'Показать по дням' }),
    ).not.toBeInTheDocument();
  });

  it('lists the average confidence of each day of the trend', async () => {
    await openFacts({
      confidenceTrend: [
        { date: '2027-01-13', averageConfidence: 4.5 },
        { date: '2027-01-14', averageConfidence: null },
        { date: '2027-01-15', averageConfidence: 3 },
      ],
    });

    const items = within(
      within(replay()).getByRole('list', { name: 'Уверенность по дням' }),
    ).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      '13 янв.4,5',
      '14 янв.—Нет чек-инов',
      '15 янв.3,0',
    ]);
  });

  it('says that there is no data when nobody has checked in', async () => {
    await openFacts({ confidenceTrend: [] });

    expect(
      within(replay()).getByRole('heading', { level: 4, name: 'Уверенность по дням' })
        .nextElementSibling,
    ).toHaveTextContent('нет данных');
    expect(screen.queryByText('Тренд появится после первого чек-ина')).not.toBeInTheDocument();
  });

  it('lists the stalled and the blocked issues and opens the card of one', async () => {
    server.use(backlogIs([]));
    await openFacts({
      stalled: {
        quietDays: 2,
        total: 1,
        issues: [
          { key: 'TKT-1', title: 'Форма входа', deleted: false, aging: { days: 6, level: 'high' } },
        ],
      },
      blocked: {
        total: 1,
        issues: [{ key: 'TKT-2', title: 'Описать API', deleted: false, days: 3 }],
      },
    });
    const { router } = current!;

    const stalled = within(replay()).getByRole('region', { name: 'Застой' });
    expect(stalled).toHaveTextContent('Рабочие дни подряд без смены статуса');
    const first = within(stalled).getByRole('listitem');
    expect(first).toHaveTextContent('TKT-1');
    expect(first).toHaveTextContent('Форма входа');
    expect(within(first).getByText('Застой 6 дн.')).toBeInTheDocument();
    const blocked = within(replay()).getByRole('region', { name: 'Блокировки' });
    expect(blocked).toHaveTextContent(
      'Рабочие дни, в которые задача была заблокирована хотя бы часть дня',
    );
    expect(within(blocked).getByRole('listitem')).toHaveTextContent('Описать API3 дн.');
    expect(replay()).not.toHaveTextContent('Показаны');

    await userEvent.click(within(blocked).getByRole('link', { name: 'TKT-2' }));

    expect(router.state.location.pathname).toBe('/o/acme/p/TKT/issues/TKT-2');
  });

  it('says how many issues are left out of a list', async () => {
    await openFacts({
      stalled: {
        quietDays: 2,
        total: 8,
        issues: [1, 2, 3, 4, 5].map((number) => ({
          key: `TKT-${number}`,
          title: `Задача ${number}`,
          deleted: false,
          aging: { days: 3, level: 'low' },
        })),
      },
    });

    const stalled = within(replay()).getByRole('region', { name: 'Застой' });
    expect(within(stalled).getAllByRole('listitem')).toHaveLength(5);
    expect(within(stalled).getByText('Показаны 5 из 8')).toBeInTheDocument();
  });

  it('shows a deleted issue with its key and title but without a link', async () => {
    await openFacts({
      stalled: {
        quietDays: 2,
        total: 1,
        issues: [
          { key: 'TKT-1', title: 'Форма входа', deleted: true, aging: { days: 6, level: 'high' } },
        ],
      },
    });

    const item = within(within(replay()).getByRole('region', { name: 'Застой' })).getByRole(
      'listitem',
    );
    expect(item).toHaveTextContent('TKT-1Форма входа');
    expect(within(item).queryByRole('link')).not.toBeInTheDocument();
  });

  it('says that no issue stood still or was blocked', async () => {
    await openFacts({});

    expect(within(replay()).getByRole('region', { name: 'Застой' })).toHaveTextContent(
      'Ни одна задача не стояла в работе дольше 2 рабочих дней',
    );
    expect(within(replay()).getByRole('region', { name: 'Блокировки' })).toHaveTextContent(
      'Заблокированных задач не было',
    );
  });

  it('shows the five newest entries of the scope log and opens the rest', async () => {
    const log = await openLog(7);
    expect(entries(log)).toEqual(['TKT-1', 'TKT-2', 'TKT-3', 'TKT-4', 'TKT-5']);

    const button = within(log).getByRole('button', { name: 'Показать все: 7' });
    await userEvent.click(button);

    expect(entries(log)).toHaveLength(7);
    expect(button).toHaveFocus();
    expect(button).toHaveAccessibleName('Показать первые 5');

    await userEvent.click(button);

    expect(entries(log)).toHaveLength(5);
    expect(button).toHaveFocus();
    expect(button).toHaveAccessibleName('Показать все: 7');
  });

  it('shows all five entries of a short log without a button', async () => {
    const log = await openLog(5);

    expect(entries(log)).toHaveLength(5);
    expect(within(log).queryByRole('button')).not.toBeInTheDocument();
  });

  it('says that the scope has not changed when the log is empty', async () => {
    const log = await openLog(0);

    expect(within(log).getByText('Скоуп не менялся')).toBeInTheDocument();
    expect(within(log).queryByRole('button')).not.toBeInTheDocument();
  });

  it('gives a Viewer the whole section', async () => {
    signedIn({ role: 'viewer', scrumRole: null, permissions: ['view'] });
    open();
    await screen.findByRole('heading', { level: 4, name: 'Изменения скоупа' });
    await screen.findByRole('heading', { level: 4, name: 'Кардиограмма' });

    expect(await replayButton()).toHaveAttribute('aria-expanded', 'true');
    expect(within(replay()).getByText('Коммит: 0 SP · Выполнено: 0 SP · —')).toBeInTheDocument();
    expect(
      within(replay())
        .getAllByRole('heading', { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual(['Кардиограмма', 'Уверенность по дням', 'Застой', 'Блокировки', 'Изменения скоупа']);
  });
});
