import type { Page } from '@playwright/test';
import { expect, test, type Account, type OrganizationSummary } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// 2027-01-11 00:30 in Moscow, but still 10 January in UTC.
const NOW = '2027-01-10T21:30:00Z';
const SPRINT_1_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

test.use({ now: NOW });

async function setTimezone(account: Account, organization: OrganizationSummary) {
  const response = await account.api.patch(`${BACKEND_URL}/api/organizations/${organization.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), 'timezone was not set').toBe(true);
}

const projectTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name, exact: true });

const backlogRows = (page: Page) =>
  page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');

test('lead completes the sprint from the board and moves the open issue to the backlog', async ({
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
  const done = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Первая',
    storyPoints: 5,
  });
  const open = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Вторая',
    storyPoints: 3,
  });
  const added = await createIssue(anna, acme, takt, { type: 'task', title: 'Третья' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Четвёртая' });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, takt, done.id, sprintId);
  await moveIssue(anna, acme, takt, open.id, sprintId, done.id);
  await startSprint(anna, acme, takt, sprintId, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });
  // One entry of the scope journal. Without an estimate it changes no sum of the summary.
  await moveIssue(anna, acme, takt, added.id, sprintId, open.id);
  await updateIssue(anna, acme, takt, done.key, { status: 'done' });
  await updateIssue(anna, acme, takt, added.key, { status: 'done' });
  await updateIssue(anna, acme, takt, open.key, { status: 'in_progress' });
  // The only open issue is stuck, so the flow lowers the score to 76.
  const block = await anna.api.put(`${projectUrl(acme, takt)}/issues/${open.key}/blocker`, {
    headers: { Origin: APP_ORIGIN },
    data: { reason: 'Жду доступ к серверу', blockingIssueId: null },
  });
  expect(block.status(), 'issue was not blocked').toBe(200);

  const page = await anna.openPage();
  const reportTab = (name: string) =>
    page.getByRole('navigation', { name: 'Виды отчётов' }).getByRole('link', { name, exact: true });
  await page.goto(`/o/${acme.slug}/p/TKT/reports/velocity`);
  await expect(
    page.getByText('Velocity появится после первого завершённого спринта'),
  ).toBeVisible();

  // No reload from here: the tabs have to see the completion in the same session.
  await projectTab(page, 'Доска').click();
  await page.getByRole('button', { name: 'Завершить спринт' }).click();

  const dialog = page.getByRole('dialog', { name: 'Завершить «Спринт 1»' });
  await expect(dialog.getByText('Коммит: 8 SP · Выполнено: 5 SP · 63%')).toBeVisible();
  const openIssues = dialog.getByRole('list', { name: 'Незакрытые задачи: 1' });
  await expect(openIssues.getByRole('listitem')).toHaveCount(1);
  for (const text of ['TKT-2', 'Вторая', 'In Progress', '3 SP']) {
    await expect(openIssues).toContainText(text);
  }
  const pulseLine = 'Пульс: 76 из 100 · Сбивка';
  await expect(dialog.getByText(pulseLine, { exact: true })).toBeVisible();
  await expect(dialog.getByRole('radio', { name: 'В бэклог' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Завершить спринт' }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Завершён', { exact: true })).toBeVisible();
  await expect(page.getByText('Коммит: 8 SP · Выполнено: 5 SP', { exact: true })).toBeVisible();
  // The stored score was counted while the blocked issue was still in the sprint.
  await expect(page.getByText(pulseLine, { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Пульс спринта' })).toHaveCount(0);
  const retro = page.getByRole('region', { name: 'Ретро', exact: true });
  await expect(retro.getByRole('link', { name: 'Начать ретро' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Отчёт по спринту' })).toBeVisible();
  const scope = page.getByRole('region', { name: 'Изменения скоупа' });
  await expect(scope.getByRole('listitem')).toHaveCount(1);
  await expect(scope.getByRole('listitem')).toContainText('Добавлена, без оценки');
  await expect(scope.getByText(/Сейчас/)).toHaveCount(0);
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText(/Осталось|Последний день|Срок вышел/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Готовность спринта' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Открыть доску' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Завершить спринт' })).toHaveCount(0);

  // No reload from here: the tab has to see the completion in the same session.
  await projectTab(page, 'Бэклог').click();
  await expect(backlogRows(page)).toHaveCount(2);
  await expect(backlogRows(page)).toContainText(['TKT-2', 'TKT-4']);

  await projectTab(page, 'Доска').click();
  await expect(page.getByText('Нет активного спринта')).toBeVisible();
  await expect(page.getByRole('button', { name: /TKT-\d/ })).toHaveCount(0);

  await projectTab(page, 'Отчёты').click();
  await reportTab('Velocity').click();
  await expect(page.getByText('Средняя velocity за 1 спринт: 5 SP', { exact: true })).toBeVisible();
});

test('lead completes the sprint into a new sprint and returns a done issue to work', async ({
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
  const done = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Первая',
    storyPoints: 5,
  });
  const second = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Вторая',
    storyPoints: 3,
  });
  const third = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Третья',
    storyPoints: 3,
  });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Четвёртая' });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, takt, done.id, sprintId);
  await moveIssue(anna, acme, takt, second.id, sprintId, done.id);
  await moveIssue(anna, acme, takt, third.id, sprintId, second.id);
  await startSprint(anna, acme, takt, sprintId, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });
  await updateIssue(anna, acme, takt, done.key, { status: 'done' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
  await page.getByRole('button', { name: 'Завершить спринт' }).click();

  const dialog = page.getByRole('dialog', { name: 'Завершить «Спринт 1»' });
  await dialog.getByRole('radio', { name: 'В новый спринт «Спринт 2», 18–31 янв.' }).check();
  await dialog.getByRole('button', { name: 'Завершить спринт' }).click();

  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(page.getByText('Завершён', { exact: true })).toBeVisible();
  const result = page.getByText('Коммит: 11 SP · Выполнено: 5 SP', { exact: true });
  await expect(result).toBeVisible();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Завершить спринт' })).toHaveCount(0);

  await projectTab(page, 'Бэклог').click();
  const sprint2Rows = page.getByRole('list', { name: 'Спринт 2' }).getByRole('listitem');
  await expect(sprint2Rows).toHaveCount(2);
  await expect(sprint2Rows).toContainText(['TKT-2', 'TKT-3']);
  await expect(backlogRows(page)).toHaveCount(1);
  await expect(backlogRows(page)).toContainText(['TKT-4']);

  // The velocity of the completed sprint is 5 SP, and the carried issues have 6 SP.
  await page.getByRole('link', { name: 'Страница спринта «Спринт 2»' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/2`);
  await expect(page.getByText('18–31 янв.')).toBeVisible();
  const velocityItem = page
    .getByRole('region', { name: 'Готовность спринта' })
    .getByRole('listitem')
    .filter({ hasText: 'Сумма SP в пределах velocity' });
  await expect(velocityItem).toContainText('Не выполнено:');
  await expect(velocityItem).toContainText('6 SP при velocity 5 SP за 1 спринт');

  // A done issue of a completed sprint is not on the board or in the backlog: the search opens it.
  await projectTab(page, 'Бэклог').click();
  const search = page.getByRole('combobox', { name: 'Поиск задач' });
  await search.fill(done.key);
  await page.getByRole('option', { name: /^TKT-1 / }).click();
  const card = page.getByRole('dialog', { name: /TKT-1/ });
  await expect(card.getByRole('combobox', { name: 'Статус: Done' })).toBeVisible();
  await expect(card.getByText('Не в спринте')).toHaveCount(0);
  await card.getByRole('combobox', { name: 'Статус: Done' }).click();
  await page.getByRole('option', { name: 'In Progress' }).click();
  await expect(card.getByRole('combobox', { name: 'Статус: In Progress' })).toBeVisible();
  await expect(card.getByText('Не в спринте')).toBeVisible();
  await card.getByRole('button', { name: 'Закрыть' }).click();
  await expect(card).toBeHidden();
  await expect(backlogRows(page)).toHaveCount(2);
  await expect(backlogRows(page)).toContainText(['TKT-1', 'TKT-4']);

  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(result).toBeVisible();
  // The velocity of the project has not changed either.
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/2`);
  await expect(velocityItem).toContainText('6 SP при velocity 5 SP за 1 спринт');
});

test('scrum master completes the sprint from the board and starts its retro', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  addProjectMember,
  createIssue,
  updateIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
    scrumRole: 'scrum_master',
  });
  const issue = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Первая',
    storyPoints: 5,
  });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, takt, issue.id, sprintId);
  await startSprint(anna, acme, takt, sprintId, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });
  await updateIssue(anna, acme, takt, issue.key, { status: 'done' });

  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await page.getByRole('button', { name: 'Завершить спринт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Завершить «Спринт 1»' });
  await dialog.getByRole('button', { name: 'Завершить спринт' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(dialog).toBeHidden();

  const retro = page.getByRole('region', { name: 'Ретро', exact: true });
  await expect(
    retro.getByText('Соберите карточки: что было хорошо, что мешало и что попробуем'),
  ).toBeVisible();
  await retro.getByRole('link', { name: 'Начать ретро' }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
  await expect(page.getByRole('heading', { level: 2, name: 'Ретро: Спринт 1' })).toBeVisible();
  for (const name of ['Что было хорошо', 'Что мешало', 'Что попробуем']) {
    const column = page.getByRole('region', { name, exact: true });
    await expect(column.getByText('Карточек пока нет')).toBeVisible();
    await expect(column.getByRole('textbox', { name: `Новая карточка: ${name}` })).toBeVisible();
    await expect(column.getByRole('listitem')).toHaveCount(0);
  }
});
