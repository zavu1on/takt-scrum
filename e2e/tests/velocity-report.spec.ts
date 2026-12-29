import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { completedSprint, history } from '../support/history';
import { tabTo } from '../support/keyboard';
import { joinOrganization } from '../support/organization-members';

// January 2049 has the same weekdays as January 2027: the 4th is a Monday.
/** The moment of an hour of Moscow time on a day of January 2049. */
const at = (day: number, hour = 10) =>
  `2049-01-${String(day).padStart(2, '0')}T${String(hour - 3).padStart(2, '0')}:00:00Z`;

const SPRINT_DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

test.use({ now: at(11) });

/**
 * The «four sprints» of the spec: commits of 20, 20, 22 and 18 SP with 10, 20, 21 and 22
 * completed SP. Each sprint takes its own day.
 */
async function completeFourSprints(write: ReturnType<typeof history>) {
  const work = [
    { done: [5, 5], left: [5, 5] },
    { done: [5, 5, 5, 5] },
    { done: [13, 8], left: [1] },
    { done: [13, 5], added: [3, 1] },
  ];
  for (const [index, sprint] of work.entries()) {
    await completedSprint(write, `Спринт ${index + 1}`, (hour) => at(4 + index, hour), sprint);
  }
}

const projectTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name, exact: true });

const reportTab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Виды отчётов' }).getByRole('link', { name, exact: true });

const burndownSection = (page: Page) => page.getByRole('region', { name: 'Burndown', exact: true });

const velocitySection = (page: Page) => page.getByRole('region', { name: 'Velocity', exact: true });

test('lead reads the velocity of four sprints and opens a sprint from the keyboard', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await completeFourSprints(history(anna, acme, takt, SPRINT_DATES));
  const reports = `/o/${acme.slug}/p/TKT/reports`;

  const page = await anna.openPage();
  await page.goto(reports);
  await expect(reportTab(page, 'Burndown')).toHaveAttribute('aria-current', 'page');
  await burndownSection(page).getByRole('combobox', { name: 'Спринт', exact: true }).click();
  await page.getByRole('option', { name: 'Спринт 1', exact: true }).click();
  await expect(page).toHaveURL(`${reports}?sprint=1`);
  const burndown = burndownSection(page).getByRole('img', { name: /^Burndown «Спринт 1»/ });
  await expect(burndown).toBeVisible();

  await reportTab(page, 'Velocity').click();
  await expect(page).toHaveURL(`${reports}/velocity`);
  await expect(reportTab(page, 'Velocity')).toHaveAttribute('aria-current', 'page');
  await expect(reportTab(page, 'Burndown')).not.toHaveAttribute('aria-current', 'page');
  await expect(reportTab(page, 'Спринты')).not.toHaveAttribute('aria-current', 'page');
  await expect(projectTab(page, 'Отчёты')).toHaveAttribute('aria-current', 'page');
  await expect(burndownSection(page)).toHaveCount(0);

  const section = velocitySection(page);
  await expect(
    section.getByText('Средняя velocity за 4 спринта: 18 SP', { exact: true }),
  ).toBeVisible();
  // What a screen reader gets instead of the columns.
  const chart = section.getByRole('img', {
    name: 'Средняя velocity за 4 спринта: 18 SP. Последний завершённый «Спринт 4»: коммит 18 SP, выполнено 22 SP',
    exact: true,
  });
  await expect(chart).toBeVisible();
  await expect(chart.locator('[data-slot="velocity-number"]')).toHaveText([
    '№ 1',
    '№ 2',
    '№ 3',
    '№ 4',
  ]);
  const committed = chart.locator('[data-slot="velocity-committed"]');
  const completed = chart.locator('[data-slot="velocity-completed"]');
  await expect(chart.locator('[data-slot="velocity-pair"]')).toHaveCount(4);
  await expect(committed).toHaveText(['20', '20', '22', '18']);
  await expect(completed).toHaveText(['10', '20', '21', '22']);
  for (const value of await chart.getByText(/^\d+$/).all()) await expect(value).toBeVisible();
  // The commit is an outline and the completed points are a solid column.
  await expect(committed.first()).toHaveCSS('border-top-style', 'solid');
  await expect(committed.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(completed.first()).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const average = chart.locator('[data-slot="velocity-average"]');
  await expect(average).toHaveCount(1);
  await expect(average).toHaveCSS('border-top-style', 'dashed');
  const committedBox = await committed.last().boundingBox();
  const completedBox = await completed.last().boundingBox();
  expect(completedBox!.height).toBeGreaterThan(committedBox!.height);

  await expect(section.getByRole('list', { name: 'Легенда' }).getByRole('listitem')).toHaveText([
    'Коммит',
    'Выполнено',
    'Средняя velocity',
  ]);
  await expect(
    section.getByText(
      'Коммит считается на старте спринта. Выполнено считается на завершении и включает задачи, добавленные после старта',
      { exact: true },
    ),
  ).toBeVisible();

  const rows = section.getByRole('table', { name: 'Velocity по спринтам' }).getByRole('row');
  // The header row comes first.
  await expect(rows).toHaveCount(5);
  await expect(rows.nth(0).getByRole('columnheader')).toHaveText([
    '№',
    'Спринт',
    'Коммит',
    'Выполнено',
  ]);
  await expect(rows.nth(1).getByRole('cell')).toHaveText(['1', 'Спринт 1', '20', '10']);
  await expect(rows.nth(2).getByRole('cell')).toHaveText(['2', 'Спринт 2', '20', '20']);
  await expect(rows.nth(3).getByRole('cell')).toHaveText(['3', 'Спринт 3', '22', '21']);
  await expect(rows.nth(4).getByRole('cell')).toHaveText(['4', 'Спринт 4', '18', '22']);

  await page.reload();
  await expect(page).toHaveURL(`${reports}/velocity`);
  await expect(reportTab(page, 'Velocity')).toHaveAttribute('aria-current', 'page');
  await expect(chart).toBeVisible();

  await page.goBack();
  await expect(page).toHaveURL(`${reports}?sprint=1`);
  await expect(reportTab(page, 'Burndown')).toHaveAttribute('aria-current', 'page');
  await expect(burndown).toBeVisible();

  await page.goForward();
  await expect(page).toHaveURL(`${reports}/velocity`);
  // Reload, so that the focus starts at the top of the page again.
  await page.reload();
  await tabTo(page, velocitySection(page).getByRole('link', { name: 'Спринт 4', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/4`);
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 4' })).toBeVisible();
});

test('lead plans the next sprint against the velocity of the last three sprints', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const write = history(anna, acme, takt, SPRINT_DATES);
  await completeFourSprints(write);
  // 26 SP is the first sum that reaches 120% of the velocity of 21 SP.
  const big = await write.createIssue(at(8, 9), 'Большая', 21);
  const small = await write.createIssue(at(8, 9), 'Малая', 5);
  const sprintId = await write.createSprint(at(8, 9), 'Спринт 5');
  for (const issue of [small, big]) await write.move(at(8, 9), issue, sprintId);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  const sprint = page.getByRole('region', { name: /^Спринт 5 / });
  await expect(sprint.getByRole('heading', { level: 2 })).toContainText('2 задачи · 26 SP');
  await expect(sprint.getByText('Velocity за 3 спринта: 21 SP', { exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Страница спринта «Спринт 5»' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/5`);
  const item = page
    .getByRole('region', { name: 'Готовность спринта' })
    .getByRole('listitem')
    .filter({ hasText: 'Сумма SP в пределах velocity' });
  await expect(item).toContainText('Не выполнено:');
  await expect(item).toContainText('26 SP при velocity 21 SP за 3 спринта');
});

test('viewer follows the velocity tab of a team that does not estimate', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  // A member of the organization who is not in the project is its viewer.
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
  const write = history(anna, acme, takt, SPRINT_DATES);
  const first = await write.createIssue(at(4, 9), 'Первая');
  const sprint1 = await write.createSprint(at(4, 9), 'Спринт 1');
  await write.move(at(4, 9), first, sprint1);
  const velocity = `/o/${acme.slug}/p/TKT/reports/velocity`;

  const page = await gleb.openPage();
  await page.goto(velocity);
  await expect(reportTab(page, 'Burndown')).toBeVisible();
  await expect(reportTab(page, 'Velocity')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Отчёты появятся после первого спринта')).toBeVisible();
  await expect(page.getByRole('img', { name: /velocity/i })).toHaveCount(0);

  await write.start(at(4), sprint1);
  await page.goto(`/o/${acme.slug}/p/TKT/reports`);
  await expect(page.getByRole('heading', { level: 2, name: 'Отчёты' })).toBeVisible();
  await expect(reportTab(page, 'Burndown')).toBeVisible();
  await expect(reportTab(page, 'Velocity')).toBeVisible();
  await expect(reportTab(page, 'Спринты')).toBeVisible();
  await expect(
    burndownSection(page).getByRole('img', { name: /^Burndown «Спринт 1»/ }),
  ).toBeVisible();

  await reportTab(page, 'Velocity').click();
  await expect(
    page.getByText('Velocity появится после первого завершённого спринта'),
  ).toBeVisible();
  await expect(reportTab(page, 'Burndown')).toBeVisible();
  await expect(page.getByRole('img', { name: /velocity/i })).toHaveCount(0);

  await write.update(at(5), first, { status: 'done' });
  await write.complete(at(5, 12), sprint1);
  await completedSprint(write, 'Спринт 2', (hour) => at(8, hour), { done: [undefined] });

  await page.reload();
  const section = velocitySection(page);
  await expect(
    section.getByText('Средняя velocity за 2 спринта: 0 SP', { exact: true }),
  ).toBeVisible();
  await expect(section.locator('[data-slot="velocity-committed"]')).toHaveText(['0', '0']);
  await expect(section.locator('[data-slot="velocity-completed"]')).toHaveText(['0', '0']);
  await expect(
    section.getByText(
      'Velocity считается в SP. В этих спринтах нет выполненных задач с оценкой, поэтому все значения равны 0',
      { exact: true },
    ),
  ).toBeVisible();
});
