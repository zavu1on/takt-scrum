import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization } from '../support/organization-members';
import { createSprint, moveIssue, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// 2027-01-11 00:30 in Moscow, but still 10 January in UTC.
const NOW = '2027-01-10T21:30:00Z';
const SPRINT_1_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };
const SPRINT_2_DATES = { startDate: '2027-01-18', endDate: '2027-01-31' };

test.use({ now: NOW });

async function setTimezone(account: Account, organization: OrganizationSummary) {
  const response = await account.api.patch(`${BACKEND_URL}/api/organizations/${organization.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), 'timezone was not set').toBe(true);
}

const sprintTab = (page: Page) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name: 'Спринт', exact: true });

const sprintUrl = (organization: OrganizationSummary, project: ProjectSummary, path: string) =>
  `/o/${organization.slug}/p/${project.key}/${path}`;

test('lead checks the readiness of a planned sprint and starts it from the backlog', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);

  // Without an active sprint the tab shows the empty state.
  const page = await anna.openPage();
  await page.goto(sprintUrl(acme, takt, 'backlog'));
  await sprintTab(page).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'sprints/active'));
  await expect(page.getByText('Нет активного спринта')).toBeVisible();
  await page.getByRole('link', { name: 'Спланировать' }).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'backlog'));

  const sprint2Id = await createSprint(anna, acme, takt, 'Спринт 2', SPRINT_2_DATES);
  await page.reload();

  // The link of the backlog section opens the checklist of the empty sprint.
  await page.getByRole('link', { name: 'Страница спринта «Спринт 2»' }).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'sprints/2'));
  const checklist = page.getByRole('region', { name: 'Готовность спринта' });
  const items = checklist.getByRole('listitem');
  await expect(items).toHaveText([
    'Не выполнено: В спринте есть задачи',
    'Не выполнено: Все задачи оценены',
  ]);

  let previousId: string | null = null;
  for (const [title, storyPoints] of [['Первая', 5], ['Вторая'], ['Третья']] as const) {
    const issue = await createIssue(anna, acme, takt, { type: 'task', title, storyPoints });
    await moveIssue(anna, acme, takt, issue.id, sprint2Id, previousId);
    previousId = issue.id;
  }
  await page.reload();
  await expect(items).toHaveText([
    'Выполнено: В спринте есть задачи',
    'Не выполнено: Все задачи оцененыБез оценки: 2',
  ]);

  await checklist.getByRole('link', { name: 'К бэклогу' }).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'backlog'));

  // No reload from here: the tab has to see the start in the same session.
  await sprintTab(page).click();
  await expect(page.getByText('Нет активного спринта')).toBeVisible();
  await page.getByRole('link', { name: 'Спланировать' }).click();

  const section = page.getByRole('region', { name: /^Спринт 2 / });
  await section.getByRole('button', { name: 'Начать спринт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Начать «Спринт 2»' });
  await dialog.getByLabel('Цель спринта').fill('Запустить онбординг');
  await dialog.getByRole('button', { name: 'Начать спринт' }).click();
  await expect(dialog).toBeHidden();

  await sprintTab(page).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'sprints/2'));
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 2' })).toBeVisible();
  await expect(page.getByText('Активный', { exact: true })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Задачи: 0 из 3' })).toBeVisible();
  await expect(checklist).toHaveCount(0);
});

test('lead follows the progress and the scope changes of the active sprint', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const issue1 = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Первая',
    storyPoints: 5,
  });
  const issue2 = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Вторая',
    storyPoints: 3,
  });
  const issue3 = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Третья',
    storyPoints: 3,
  });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, takt, issue1.id, sprintId);
  await moveIssue(anna, acme, takt, issue2.id, sprintId, issue1.id);
  await startSprint(anna, acme, takt, sprintId, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });
  await moveIssue(anna, acme, takt, issue3.id, sprintId, issue2.id);
  await updateIssue(anna, acme, takt, issue1.key, { status: 'done' });

  const page = await anna.openPage();
  await page.goto(sprintUrl(acme, takt, 'backlog'));
  await sprintTab(page).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'sprints/1'));
  await expect(sprintTab(page)).toHaveAttribute('aria-current', 'page');

  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Активный', { exact: true })).toBeVisible();
  await expect(page.getByText('4–17 янв.')).toBeVisible();
  await expect(page.getByText('Запустить онбординг')).toBeVisible();
  await expect(page.getByText('Осталось 6 дн.')).toBeVisible();
  await expect(page.getByText('Задачи: 1 из 3')).toBeVisible();
  await expect(page.getByText('SP: 5 из 11')).toBeVisible();
  const scope = page.getByRole('region', { name: 'Изменения скоупа' });
  await expect(scope.getByText('Коммит: 8 SP · Сейчас: 11 SP (+3)')).toBeVisible();

  await updateIssue(anna, acme, takt, issue2.key, { storyPoints: 5 });
  await moveIssue(anna, acme, takt, issue1.id, null);
  await page.reload();

  // The newest change is the first one.
  const entries = scope.getByRole('listitem');
  await expect(entries).toHaveCount(3);
  const expected = [
    { key: issue1.key, title: 'Первая', change: 'Убрана, 5 SP' },
    { key: issue2.key, title: 'Вторая', change: 'Оценка: 3 → 5 SP' },
    { key: issue3.key, title: 'Третья', change: 'Добавлена, 3 SP' },
  ];
  for (const [index, { key, title, change }] of expected.entries()) {
    const entry = entries.nth(index);
    await expect(entry.getByRole('link', { name: key })).toBeVisible();
    await expect(entry.getByText(title, { exact: true })).toBeVisible();
    await expect(entry.getByText(change, { exact: true })).toBeVisible();
    await expect(entry.getByText('Анна', { exact: true })).toBeVisible();
    await expect(entry.locator('time')).toHaveAttribute('datetime', '2027-01-10T21:30:00.000Z');
  }

  const deleted = await anna.api.delete(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/${issue2.key}`,
    { headers: { Origin: APP_ORIGIN } },
  );
  expect(deleted.ok(), `issue was not deleted: ${deleted.status()}`).toBe(true);
  await page.reload();

  const deletedEntry = entries.filter({ hasText: 'Оценка: 3 → 5 SP' });
  await expect(deletedEntry.getByText(issue2.key, { exact: true })).toBeVisible();
  await expect(deletedEntry.getByText('Вторая', { exact: true })).toBeVisible();
  await expect(deletedEntry.getByRole('link')).toHaveCount(0);

  await page.getByRole('link', { name: 'Открыть доску' }).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'board'));
});

test('viewer opens the page of the active sprint from the backlog', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const issue = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Первая',
    storyPoints: 5,
  });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, takt, issue.id, sprintId);

  // A member of the organization outside the project is a Viewer of it.
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(sprintUrl(acme, takt, 'backlog'));
  await expect(sprintTab(page)).toBeVisible();

  await startSprint(anna, acme, takt, sprintId, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });
  await page.reload();
  await page.getByRole('link', { name: 'Страница спринта «Спринт 1»' }).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'sprints/1'));

  await page.goto(sprintUrl(acme, takt, 'sprints/1'));
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Активный', { exact: true })).toBeVisible();
  await expect(page.getByText('4–17 янв.')).toBeVisible();
  await expect(page.getByText('Запустить онбординг')).toBeVisible();
  await expect(page.getByText('Осталось 6 дн.')).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Задачи: 0 из 1' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'SP: 0 из 5' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Открыть доску' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Изменения скоупа' })).toContainText(
    'Скоуп не менялся',
  );

  await page.goto(sprintUrl(acme, takt, 'sprints/99'));
  await expect(sprintTab(page)).toBeVisible();
  await expect(page.getByText('Спринт не найден')).toBeVisible();
  await page.getByRole('link', { name: 'К бэклогу' }).click();
  await expect(page).toHaveURL(sprintUrl(acme, takt, 'backlog'));
});
