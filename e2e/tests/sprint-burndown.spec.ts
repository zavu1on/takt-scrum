import type { Page } from '@playwright/test';
import { expect, test, type Account, type OrganizationSummary } from '../fixtures';
import { history } from '../support/history';
import { tabTo } from '../support/keyboard';
import { joinOrganization } from '../support/organization-members';
import { cardIn, dragCard } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// January 2049 has the same weekdays as January 2027: the 4th is a Monday.
/** The moment of 10:00 in Moscow on a day of January 2049. */
const at = (day: number, hour = 10) =>
  `2049-01-${String(day).padStart(2, '0')}T${String(hour - 3).padStart(2, '0')}:00:00Z`;

const SPRINT_DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

// Monday of the second week, 10:00 in Moscow.
test.use({ now: at(11) });

async function setTimezone(account: Account, organization: OrganizationSummary) {
  const response = await account.api.patch(`${BACKEND_URL}/api/organizations/${organization.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), 'timezone was not set').toBe(true);
}

/**
 * The default sprint of the spec: started on 4 January with a commit of 20 SP in TKT-1 (5),
 * TKT-2 (2) and TKT-3 (13). TKT-4 (3) waits in the backlog.
 */
async function startDefaultSprint(write: ReturnType<typeof history>) {
  const tkt1 = await write.createIssue(at(4, 9), 'Первая', 5);
  const tkt2 = await write.createIssue(at(4, 9), 'Вторая', 2);
  const tkt3 = await write.createIssue(at(4, 9), 'Третья', 13);
  const tkt4 = await write.createIssue(at(4, 9), 'Четвёртая', 3);
  const sprintId = await write.createSprint(at(4, 9), 'Спринт 1');
  for (const issue of [tkt3, tkt2, tkt1]) await write.move(at(4, 9), issue, sprintId);
  await write.start(at(4), sprintId);
  return { sprintId, tkt1, tkt2, tkt3, tkt4 };
}

/** The "week of work" of the spec on top of the default sprint. */
async function workOneWeek(write: ReturnType<typeof history>) {
  const { sprintId, tkt1, tkt2, tkt4 } = await startDefaultSprint(write);
  await write.update(at(5), tkt1, { status: 'done' });
  await write.move(at(7), tkt4, sprintId);
  await write.update(at(8), tkt1, { status: 'in_progress' });
  // Saturday.
  await write.update(at(9), tkt2, { status: 'done' });
}

const projectTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name, exact: true });

const burndownSection = (page: Page) => page.getByRole('region', { name: 'Burndown', exact: true });

const scopeSection = (page: Page) => page.getByRole('region', { name: 'Изменения скоупа' });

const description = (remaining: number) =>
  `Burndown «Спринт 1»: сегодня осталось ${remaining} SP, по идеальной линии на конец дня 8 SP`;

/** Drags `TKT-1` from To Do to Done on the open board. */
async function moveFirstIssueToDone(page: Page) {
  const column = (name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
  const done = column('Done');
  const moved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      response.url().includes('/issues/TKT-1/board-status'),
  );
  await dragCard(page, cardIn(column('To Do'), 'TKT-1'), done);
  expect((await moved).status()).toBe(204);
  await expect(cardIn(done, 'TKT-1')).toBeVisible();
}

test('lead reads the burndown of a week of work and opens an added issue from the keyboard', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const write = history(anna, acme, takt, SPRINT_DATES);
  await workOneWeek(write);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await projectTab(page, 'Отчёты').click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/reports`);
  await expect(projectTab(page, 'Отчёты')).toHaveAttribute('aria-current', 'page');

  const chart = page.getByRole('img', { name: description(21), exact: true });
  await expect(chart).toBeVisible();

  // One unit of width is a day, and the bottom of the chart is 100.
  const ideal = chart.locator('[data-slot="burndown-ideal"]');
  await expect(ideal).toHaveAttribute('points', /^0,.* 14,100$/);
  await expect(ideal).not.toHaveCSS('stroke-dasharray', 'none');
  const remaining = chart.locator('[data-slot="burndown-remaining"]');
  // From the start on the left edge of 4 January to the end of 11 January.
  await expect(remaining).toHaveAttribute('points', /^0,\S+( \S+){7} 8,\S+$/);
  await expect(remaining).toHaveCSS('stroke-dasharray', 'none');
  await expect(chart.locator('[data-slot="burndown-point"]')).toHaveCount(9);
  const diamond = chart.locator('[data-slot="burndown-diamond"]');
  await expect(diamond).toHaveCount(1);
  await expect(diamond).toBeVisible();
  await expect(diamond).toHaveAttribute('data-date', '2049-01-07');
  await expect(chart.locator('[data-slot="burndown-off-day"]')).toHaveCount(4);

  const scope = scopeSection(page);
  const added = scope.getByRole('list', { name: '7 янв.' }).getByRole('listitem');
  await expect(added).toHaveCount(1);
  await expect(added).toContainText('TKT-4');
  await expect(added).toContainText('Добавлена, 3 SP');

  const toggle = page.getByRole('button', { name: 'Показать по дням' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const rows = page.getByRole('table', { name: 'Burndown по дням' }).getByRole('row');
  const expected: Array<[RegExp, string, string]> = [
    [/^Старт$/, '20', '20'],
    [/^4 янв\.$/, '18', '20'],
    [/^5 янв\.$/, '16', '15'],
    [/^6 янв\.$/, '14', '15'],
    [/^7 янв\.$/, '12', '18'],
    [/^8 янв\.$/, '10', '23'],
    [/^9 янв\.\s*нерабочий день$/, '10', '21'],
    [/^10 янв\.\s*нерабочий день$/, '10', '21'],
    [/^11 янв\.\s*сегодня$/, '8', '21'],
  ];
  // The header row comes first.
  await expect(rows).toHaveCount(expected.length + 1);
  for (const [index, [day, idealValue, remainingValue]] of expected.entries()) {
    const row = rows.nth(index + 1);
    await expect(row.getByRole('rowheader')).toHaveText(day);
    await expect(row.getByRole('cell')).toHaveText([idealValue, remainingValue]);
  }

  // Reload, so that the focus starts at the top of the page again.
  await page.reload();
  const link = scopeSection(page).getByRole('link', { name: 'TKT-4' });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-4`);
  await expect(page.getByRole('dialog', { name: /TKT-4/ })).toBeVisible();
});

test('lead sees the scope changes of the sprint grouped by days', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const write = history(anna, acme, takt, SPRINT_DATES);
  const { sprintId, tkt1, tkt2, tkt4 } = await startDefaultSprint(write);
  await write.move(at(7), tkt4, sprintId);
  await write.update(at(8), tkt2, { storyPoints: 5 });
  await write.move(at(8, 11), tkt1, null);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/reports`);

  const scope = scopeSection(page);
  await expect(scope.getByRole('heading', { level: 5 })).toHaveText(['7 янв.', '8 янв.']);
  const added = scope.getByRole('list', { name: '7 янв.' }).getByRole('listitem');
  await expect(added).toHaveCount(1);
  await expect(added).toContainText('TKT-4');
  await expect(added).toContainText('Добавлена, 3 SP');
  const changed = scope.getByRole('list', { name: '8 янв.' }).getByRole('listitem');
  await expect(changed).toHaveCount(2);
  await expect(changed.nth(0)).toContainText('TKT-2');
  await expect(changed.nth(0)).toContainText('Оценка: 2 → 5 SP');
  await expect(changed.nth(1)).toContainText('TKT-1');
  await expect(changed.nth(1)).toContainText('Убрана, 5 SP');
});

test('lead moves an issue to Done on the board and sees the new remaining work', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await startDefaultSprint(history(anna, acme, takt, SPRINT_DATES));

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/reports`);
  await expect(page.getByRole('img', { name: description(20), exact: true })).toBeVisible();

  // No reload from here: the reports have to ask for the burndown again in the same session.
  await projectTab(page, 'Доска').click();
  await moveFirstIssueToDone(page);

  await projectTab(page, 'Отчёты').click();
  await expect(page.getByRole('img', { name: description(15), exact: true })).toBeVisible();
});

const reading = (remaining: number, ideal = 8) =>
  `Сегодня осталось ${remaining} SP, по идеальной линии на конец дня ${ideal} SP`;

test('lead reads the burndown on the sprint page and opens the full one from the keyboard', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await workOneWeek(history(anna, acme, takt, SPRINT_DATES));

  const page = await anna.openPage();
  const sprintPage = `/o/${acme.slug}/p/TKT/sprints/1`;
  await page.goto(sprintPage);
  const section = burndownSection(page);
  await expect(section.getByText(reading(21), { exact: true })).toBeVisible();
  const chart = section.getByRole('img', { name: description(21), exact: true });
  await expect(chart).toBeVisible();
  const ideal = chart.locator('[data-slot="burndown-ideal"]');
  await expect(ideal).toHaveAttribute('points', /^0,.* 14,100$/);
  await expect(ideal).not.toHaveCSS('stroke-dasharray', 'none');
  const remaining = chart.locator('[data-slot="burndown-remaining"]');
  await expect(remaining).toHaveAttribute('points', /^0,\S+( \S+){7} 8,\S+$/);
  await expect(remaining).toHaveCSS('stroke-dasharray', 'none');
  const diamond = chart.locator('[data-slot="burndown-diamond"]');
  await expect(diamond).toHaveCount(1);
  await expect(diamond).toBeVisible();
  await expect(diamond).toHaveAttribute('data-date', '2049-01-07');
  await expect(chart.locator('[data-slot="burndown-off-day"]')).toHaveCount(4);
  await expect(section.getByRole('list', { name: 'Легенда' })).toHaveCount(0);
  await expect(section.getByRole('button', { name: 'Показать по дням' })).toHaveCount(0);
  await expect(section.getByRole('combobox', { name: 'Спринт', exact: true })).toHaveCount(0);

  const link = section.getByRole('link', { name: 'Полный burndown', exact: true });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/reports?sprint=1`);
  const report = burndownSection(page);
  await expect(report.getByRole('combobox', { name: 'Спринт', exact: true })).toHaveText(
    'Спринт 1',
  );
  await expect(report.getByRole('img', { name: description(21), exact: true })).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(sprintPage);
  await expect(section.getByText(reading(21), { exact: true })).toBeVisible();
  await expect(chart).toBeVisible();
});

test('lead moves an issue to Done on the board and sees it on the sprint page', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await startDefaultSprint(history(anna, acme, takt, SPRINT_DATES));

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
  const section = burndownSection(page);
  await expect(section.getByText(reading(20), { exact: true })).toBeVisible();

  // No reload from here: the sprint page has to ask for the burndown again in the same session.
  await projectTab(page, 'Доска').click();
  await moveFirstIssueToDone(page);

  await projectTab(page, 'Спринт').click();
  await expect(section.getByText(reading(15), { exact: true })).toBeVisible();
  await expect(section.getByRole('img', { name: description(15), exact: true })).toBeVisible();
});

test('lead retries the burndown of the sprint page after a server error', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await startDefaultSprint(history(anna, acme, takt, SPRINT_DATES));

  const page = await anna.openPage();
  const burndownRequest = '**/sprints/1/burndown';
  await page.route(burndownRequest, (route) =>
    route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR', message: 'Internal error' } }),
  );
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);

  const section = burndownSection(page);
  const failure = section.getByRole('alert');
  await expect(failure).toContainText('Не удалось загрузить burndown');
  const rest = [
    page.getByRole('region', { name: 'Пульс спринта' }).getByText(/^\d+ из 100$/),
    page.getByRole('progressbar', { name: 'Задачи: 0 из 3' }),
    page.getByRole('progressbar', { name: 'SP: 0 из 20' }),
    page.getByRole('region', { name: 'Дайджест команды' }).getByText('Анна', { exact: true }),
  ];
  for (const part of rest) await expect(part).toBeVisible();

  await page.unroute(burndownRequest);
  await failure.getByRole('button', { name: 'Повторить' }).click();

  await expect(section.getByRole('img', { name: description(20), exact: true })).toBeVisible();
  await expect(failure).toHaveCount(0);
  for (const part of rest) await expect(part).toBeVisible();
});

/** A project of Anna with Gleb, who is in the organization only, so he is its viewer. */
const viewerTest = test.extend<{
  viewing: { acme: OrganizationSummary; gleb: Account; write: ReturnType<typeof history> };
}>({
  viewing: async (
    { createAccount, verifyEmail, createOrganization, inviteMembers, createProject },
    use,
  ) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    await setTimezone(anna, acme);
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const gleb = await createAccount('Глеб');
    await verifyEmail(gleb);
    await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
    await use({ acme, gleb, write: history(anna, acme, takt, SPRINT_DATES) });
  },
});

test.describe('as a viewer of the sprint page', () => {
  test.describe('in the first week', () => {
    viewerTest.use({ now: at(6) });

    viewerTest('viewer sees the burndown of a sprint without estimates', async ({ viewing }) => {
      const { acme, gleb, write } = viewing;
      const tkt1 = await write.createIssue(at(4, 9), 'Первая');
      const tkt2 = await write.createIssue(at(4, 9), 'Вторая');
      const tkt3 = await write.createIssue(at(4, 9), 'Третья');
      const sprintId = await write.createSprint(at(4, 9), 'Спринт 1');
      for (const issue of [tkt3, tkt2, tkt1]) await write.move(at(4, 9), issue, sprintId);
      await write.start(at(4), sprintId);
      await write.update(at(5), tkt1, { status: 'done' });

      const page = await gleb.openPage();
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const section = burndownSection(page);
      await expect(
        section.getByText(
          'Сегодня в остатке 2 задачи, по идеальной линии на конец дня 2,1 задачи',
          {
            exact: true,
          },
        ),
      ).toBeVisible();
      await expect(
        section.getByRole('img', {
          name: 'Burndown «Спринт 1»: сегодня в остатке 2 задачи, по идеальной линии на конец дня 2,1 задачи',
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        section.getByText('Задачи не оценены, поэтому burndown построен по числу задач', {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        section.getByRole('link', { name: 'Полный burndown', exact: true }),
      ).toBeVisible();
    });
  });

  test.describe('after the end date', () => {
    viewerTest.use({ now: at(19) });

    viewerTest('viewer sees the burndown of an overdue sprint', async ({ viewing }) => {
      const { acme, gleb, write } = viewing;
      await startDefaultSprint(write);

      const page = await gleb.openPage();
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const section = burndownSection(page);
      await expect(section.getByText(reading(20, 0), { exact: true })).toBeVisible();
      const chart = section.getByRole('img', {
        name: 'Burndown «Спринт 1»: сегодня осталось 20 SP, по идеальной линии на конец дня 0 SP',
        exact: true,
      });
      await expect(chart).toBeVisible();
      // The chart goes on to today: the 16th day from 4 January is 19 January.
      await expect(chart.locator('time').last()).toHaveAttribute('datetime', '2049-01-19');
      await expect(chart.locator('[data-slot="burndown-remaining"]')).toHaveAttribute(
        'points',
        / 16,\S+$/,
      );
    });
  });
});

test('viewer opens the reports before and after the first sprint and chooses the completed one', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  // A member of the organization who is not in the project is its viewer.
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
  const write = history(anna, acme, takt, SPRINT_DATES);
  const tkt1 = await write.createIssue(at(4, 9), 'Первая');
  const tkt2 = await write.createIssue(at(4, 9), 'Вторая');
  const tkt3 = await write.createIssue(at(4, 9), 'Третья');
  const sprint1 = await write.createSprint(at(4, 9), 'Спринт 1');
  for (const issue of [tkt3, tkt2, tkt1]) await write.move(at(4, 9), issue, sprint1);

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/reports`);
  const title = page.getByRole('heading', { level: 2, name: 'Отчёты' });
  await expect(title).toBeVisible();
  await expect(page.getByText('Отчёты появятся после первого спринта')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Burndown/ })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Спринт', exact: true })).toHaveCount(0);

  await write.start(at(4), sprint1);
  await write.update(at(5), tkt1, { status: 'done' });
  await write.complete(at(8, 12), sprint1);
  const tkt4 = await write.createIssue(at(11, 9), 'Четвёртая', 5);
  const dates = { startDate: '2049-01-11', endDate: '2049-01-24' };
  const sprint2 = await write.createSprint(at(11, 9), 'Спринт 2', dates);
  await write.move(at(11, 9), tkt4, sprint2);
  await write.start(at(11, 9), sprint2, dates);

  await page.reload();
  await expect(title).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Виды отчётов' }).getByRole('link')).toHaveText(
    ['Burndown', 'Velocity', 'Спринты'],
  );
  const section = burndownSection(page);
  const select = section.getByRole('combobox', { name: 'Спринт', exact: true });
  const activeChart = section.getByRole('img', {
    name: 'Burndown «Спринт 2»: сегодня осталось 5 SP, по идеальной линии на конец дня 4,5 SP',
    exact: true,
  });
  await expect(select).toHaveText('Спринт 2');
  await expect(activeChart).toBeVisible();
  const note = section.getByText('Задачи не оценены, поэтому burndown построен по числу задач');
  await expect(note).toHaveCount(0);

  await select.click();
  await page.getByRole('option', { name: 'Спринт 1', exact: true }).click();
  const completedChart = section.getByRole('img', {
    name: 'Burndown «Спринт 1»: на завершении в остатке 2 задачи, по идеальной линии на конец дня 1,5 задачи',
    exact: true,
  });
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/reports?sprint=1`);
  await expect(completedChart).toBeVisible();
  await expect(note).toBeVisible();

  await page.reload();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/reports?sprint=1`);
  await expect(select).toHaveText('Спринт 1');
  await expect(completedChart).toBeVisible();
  await expect(activeChart).toHaveCount(0);
});

test.describe('after the sprint is over', () => {
  test.use({ now: at(18) });

  test('lead reads the description of a completed sprint', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    await setTimezone(anna, acme);
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const write = history(anna, acme, takt, SPRINT_DATES);
    const { sprintId, tkt1, tkt2 } = await startDefaultSprint(write);
    await write.update(at(5), tkt1, { status: 'done' });
    await write.update(at(5), tkt2, { status: 'done' });
    await write.complete(at(14), sprintId);

    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/reports`);
    await expect(
      page.getByRole('img', {
        name: 'Burndown «Спринт 1»: на завершении осталось 13 SP, по идеальной линии на конец дня 2 SP',
        exact: true,
      }),
    ).toBeVisible();
  });
});
