import type { Locator, Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type IssueSummary,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization } from '../support/organization-members';
import { cardIn, dragCard, projectUrl } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// January 2049 has the same weekdays as January 2027: the 4th is a Monday.
/** The moment of 10:00 in Moscow on a day of January 2049. */
const at = (day: number, hour = 10) =>
  `2049-01-${String(day).padStart(2, '0')}T${String(hour - 3).padStart(2, '0')}:00:00Z`;

const SPRINT_DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

// Monday of the second week, 10:00 in Moscow.
test.use({ now: at(11) });

/** Writes the history of one project through the API, each request at its own server time. */
function history(account: Account, organization: OrganizationSummary, project: ProjectSummary) {
  const base = projectUrl(organization, project);
  const send = async (
    method: 'post' | 'put' | 'patch',
    url: string,
    time: string,
    data: unknown,
    status: number,
  ) => {
    const response = await account.api[method](url, {
      headers: { Origin: APP_ORIGIN, 'X-Takt-Now': time },
      data,
    });
    expect(response.status(), `${method} ${url} at ${time}`).toBe(status);
    return response;
  };
  return {
    async createIssue(time: string, title: string, storyPoints?: number) {
      const response = await send(
        'post',
        `${base}/issues`,
        time,
        { type: 'task', title, storyPoints },
        201,
      );
      return (await response.json()) as IssueSummary;
    },
    async createSprint(time: string, name: string, dates = SPRINT_DATES) {
      const response = await send('post', `${base}/sprints`, time, { name, ...dates }, 201);
      return ((await response.json()) as { id: string }).id;
    },
    async move(time: string, issue: IssueSummary, sprintId: string | null) {
      const body = { sprintId, afterIssueId: null };
      await send('put', `${base}/issues/${issue.id}/backlog-position`, time, body, 204);
    },
    async start(time: string, sprintId: string, dates = SPRINT_DATES) {
      const body = { goal: 'Запустить онбординг', ...dates };
      await send('post', `${base}/sprints/${sprintId}/start`, time, body, 200);
    },
    async complete(time: string, sprintId: string) {
      const body = { openIssuesTo: 'backlog' };
      await send('post', `${base}/sprints/${sprintId}/complete`, time, body, 200);
    },
    async update(
      time: string,
      issue: IssueSummary,
      changes: { status?: 'in_progress' | 'done'; storyPoints?: number },
    ) {
      await send('patch', `${base}/issues/${issue.key}`, time, changes, 200);
    },
  };
}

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

const projectTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name, exact: true });

const burndownSection = (page: Page) => page.getByRole('region', { name: 'Burndown', exact: true });

const scopeSection = (page: Page) => page.getByRole('region', { name: 'Изменения скоупа' });

const description = (remaining: number) =>
  `Burndown «Спринт 1»: сегодня осталось ${remaining} SP, по идеальной линии на конец дня 8 SP`;

/** Presses Tab from the current focus until the element has it. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(target).toBeFocused();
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
  const write = history(anna, acme, takt);
  const { sprintId, tkt1, tkt2, tkt4 } = await startDefaultSprint(write);
  await write.update(at(5), tkt1, { status: 'done' });
  await write.move(at(7), tkt4, sprintId);
  await write.update(at(8), tkt1, { status: 'in_progress' });
  // Saturday.
  await write.update(at(9), tkt2, { status: 'done' });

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
  const write = history(anna, acme, takt);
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
  await startDefaultSprint(history(anna, acme, takt));

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/reports`);
  await expect(page.getByRole('img', { name: description(20), exact: true })).toBeVisible();

  // No reload from here: the reports have to ask for the burndown again in the same session.
  await projectTab(page, 'Доска').click();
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

  await projectTab(page, 'Отчёты').click();
  await expect(page.getByRole('img', { name: description(15), exact: true })).toBeVisible();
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
  const write = history(anna, acme, takt);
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
    const write = history(anna, acme, takt);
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
