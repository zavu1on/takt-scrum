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
const SPRINT_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

test.use({ now: NOW });

async function setTimezone(account: Account, organization: OrganizationSummary) {
  const response = await account.api.patch(`${BACKEND_URL}/api/organizations/${organization.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), 'timezone was not set').toBe(true);
}

/** The user id of a project member, which is the value of an assignee. */
async function assigneeIdOf(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  name: string,
) {
  const response = await account.api.get(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/members`,
  );
  const members = (await response.json()) as Array<{ userId: string; name: string }>;
  const found = members.find((member) => member.name === name);
  expect(found, `${name} is not a project member`).toBeDefined();
  return found!.userId;
}

const myIssues = (page: Page) => page.getByRole('region', { name: 'Мои задачи' });
const activeSprints = (page: Page) => page.getByRole('region', { name: 'Активные спринты' });
const homeLink = (page: Page) => page.getByRole('link', { name: 'Главная', exact: true });

test('Anna sees her issues and the active sprints of two projects, closes an issue and opens a sprint', async ({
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
  const web = await createProject(anna, acme, { name: 'Web', key: 'WEB' });
  const annaId = await assigneeIdOf(anna, acme, takt, 'Анна');

  const login = await createIssue(anna, acme, takt, {
    type: 'story',
    title: 'Форма входа',
    storyPoints: 5,
  });
  const done = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Настроить CI',
    storyPoints: 3,
  });
  const open = await createIssue(anna, acme, takt, { type: 'task', title: 'Описать API' });
  const taktSprint = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_DATES);
  await moveIssue(anna, acme, takt, login.id, taktSprint);
  await moveIssue(anna, acme, takt, done.id, taktSprint, login.id);
  await moveIssue(anna, acme, takt, open.id, taktSprint, done.id);
  await startSprint(anna, acme, takt, taktSprint, {
    goal: 'Запустить онбординг',
    ...SPRINT_DATES,
  });
  await updateIssue(anna, acme, takt, login.key, {
    assigneeId: annaId,
    priority: 'high',
    status: 'in_progress',
  });
  await updateIssue(anna, acme, takt, done.key, { status: 'done' });

  const urgent = await createIssue(anna, acme, web, { type: 'bug', title: 'Упал лендинг' });
  const banner = await createIssue(anna, acme, web, { type: 'task', title: 'Обновить баннер' });
  const webSprint = await createSprint(anna, acme, web, 'Спринт 1', SPRINT_DATES);
  await moveIssue(anna, acme, web, banner.id, webSprint);
  await startSprint(anna, acme, web, webSprint, { goal: 'Обновить сайт', ...SPRINT_DATES });
  await updateIssue(anna, acme, web, urgent.key, {
    assigneeId: annaId,
    priority: 'urgent',
    status: 'todo',
  });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Acme' })).toBeVisible();
  await expect(page.getByText('Здравствуйте, Анна!')).toBeVisible();

  // The issue of the active sprint goes before the urgent one from the backlog.
  const rows = myIssues(page).getByRole('listitem');
  await expect(rows).toHaveText([/TKT-1/, /WEB-1/]);

  const loginRow = rows.filter({ hasText: 'TKT-1' });
  await expect(loginRow.getByRole('link', { name: 'TKT-1 Форма входа' })).toBeVisible();
  await expect(loginRow.getByText('In Progress', { exact: true })).toBeVisible();
  await expect(loginRow.getByRole('img', { name: 'Приоритет: Высокий' })).toBeVisible();
  await expect(loginRow.getByLabel('Оценка: 5')).toHaveText('5');
  await expect(loginRow.getByText('Спринт 1', { exact: true })).toBeVisible();
  await expect(rows.filter({ hasText: 'WEB-1' })).not.toContainText('Спринт 1');

  const cards = activeSprints(page).getByRole('listitem');
  await expect(cards).toHaveCount(2);
  const taktCard = cards.filter({ hasText: 'Takt' });
  await expect(taktCard.getByRole('link', { name: 'TKT Спринт 1' })).toBeVisible();
  await expect(taktCard.getByText('TKT', { exact: true })).toBeVisible();
  await expect(taktCard.getByText('Takt', { exact: true })).toBeVisible();
  await expect(taktCard.getByText('Запустить онбординг')).toBeVisible();
  await expect(taktCard.getByText('Осталось 6 дн.')).toBeVisible();
  await expect(taktCard.getByText('Задачи: 1 из 3')).toBeVisible();
  await expect(taktCard.getByText('SP: 3 из 8')).toBeVisible();
  const taktPulse = taktCard.getByText('Пульс: 83 из 100 · Ровный ритм', { exact: true });
  await expect(taktPulse).toBeVisible();
  const webCard = cards.filter({ has: page.getByRole('link', { name: 'WEB Спринт 1' }) });
  const webPulse = webCard.getByText('Пульс: 59 из 100 · Сбивка', { exact: true });
  await expect(webPulse).toBeVisible();
  // The icons of the zones have no names, so their drawings are compared.
  await expect(taktPulse.locator('svg')).toHaveCount(1);
  await expect(webPulse.locator('svg')).toHaveCount(1);
  expect(await taktPulse.locator('svg').innerHTML()).not.toBe(
    await webPulse.locator('svg').innerHTML(),
  );
  await expect(activeSprints(page).locator('[data-slot="pulse-heart"]')).toHaveCount(0);

  await myIssues(page).getByRole('link', { name: 'WEB-1 Упал лендинг' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/issues/WEB-1`);
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: 'Упал лендинг' }),
  ).toBeVisible();

  await homeLink(page).click();
  await myIssues(page).getByRole('link', { name: 'TKT-1 Форма входа' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog');
  await card.getByRole('combobox', { name: 'Статус: In Progress' }).click();
  await page.getByRole('option', { name: 'Done' }).click();
  await expect(card.getByRole('combobox', { name: 'Статус: Done' })).toBeVisible();

  await homeLink(page).click();
  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await expect(rows).toHaveText([/WEB-1/]);
  await expect(taktCard.getByText('Задачи: 2 из 3')).toBeVisible();
  await expect(taktCard.getByText('SP: 8 из 8')).toBeVisible();
  await expect(
    taktCard.getByText('Пульс: 100 из 100 · Ровный ритм', { exact: true }),
  ).toBeVisible();

  await activeSprints(page).getByRole('link', { name: 'WEB Спринт 1' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/sprints/1`);
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Обновить сайт')).toBeVisible();
});

test('a long list of issues shows ten of them until Anna asks for all', async ({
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
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const annaId = await assigneeIdOf(anna, acme, takt, 'Анна');
  for (let number = 1; number <= 12; number++) {
    const issue = await createIssue(anna, acme, takt, { type: 'task', title: `Задача ${number}` });
    await updateIssue(anna, acme, takt, issue.key, { assigneeId: annaId });
  }

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  const rows = myIssues(page).getByRole('listitem');
  await expect(rows).toHaveCount(10);
  const showAll = myIssues(page).getByRole('button', { name: 'Показать все (12)' });
  await showAll.click();

  await expect(rows).toHaveCount(12);
  await expect(showAll).toHaveCount(0);
});

test('a new organization: a member waits for a project, and the owner creates the first one from the home', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const flag = await anna.api.patch(`${BACKEND_URL}/api/organizations/${acme.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { membersCanCreateProjects: false },
  });
  expect(flag.ok(), `flag update failed: ${flag.status()}`).toBe(true);
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));

  const veraPage = await vera.openPage();
  await veraPage.goto(`/o/${acme.slug}`);
  await expect(veraPage.getByRole('heading', { name: 'Проектов пока нет' })).toBeVisible();
  await expect(
    veraPage.getByText('Проект может создать владелец или администратор организации'),
  ).toBeVisible();
  await expect(veraPage.getByRole('button', { name: 'Создать проект' })).toHaveCount(0);
  await expect(veraPage.getByRole('button', { name: 'Загрузить пример' })).toHaveCount(0);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Создайте первый проект' })).toBeVisible();
  await expect(myIssues(page)).toHaveCount(0);
  await expect(activeSprints(page)).toHaveCount(0);

  await page.getByRole('button', { name: 'Создать проект' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новый проект' });
  await dialog.getByLabel('Название').fill('Takt');
  await expect(dialog.getByLabel('Ключ')).toHaveValue('TKT');
  await expect(dialog.getByText('Ключ свободен')).toBeVisible();
  await dialog.getByRole('button', { name: 'Создать', exact: true }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);

  await homeLink(page).click();
  await expect(myIssues(page).getByText('Незакрытых задач нет')).toBeVisible();
  await expect(activeSprints(page).getByText('Активных спринтов нет')).toBeVisible();
});

test('the owner loads the example from the empty home and starts its first sprint', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Создайте первый проект' })).toBeVisible();
  await page.getByRole('button', { name: 'Загрузить пример' }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/PRM/backlog`);
  const backlogRows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  // Three epics and twelve issues.
  await expect(backlogRows).toHaveCount(15);
  await expect(backlogRows.first()).toContainText('Расписание занятий');
  await expect(backlogRows.filter({ hasText: 'PRM-4' })).toContainText(
    'Настроить базу данных занятий',
  );
  await expect(backlogRows.last()).toContainText('Собрать отзывы о занятии');
  await expect(
    page.getByRole('navigation', { name: 'Организация' }).getByRole('link', { name: /Пример/ }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Создать спринт' }).click();
  const newSprint = page.getByRole('dialog', { name: 'Новый спринт' });
  await newSprint.getByRole('button', { name: 'Создать' }).click();
  await expect(newSprint).toBeHidden();
  const sprint = page.getByRole('region', { name: /^Спринт 1 / });
  const sprintRows = page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem');

  await page.getByRole('button', { name: 'Действия с задачей PRM-4' }).click();
  await page.getByRole('menuitem', { name: 'Переместить в «Спринт 1»' }).click();
  await expect(sprintRows).toHaveText([/PRM-4/]);
  await page.getByRole('button', { name: 'Действия с задачей PRM-5' }).click();
  await page.getByRole('menuitem', { name: 'Переместить в «Спринт 1»' }).click();
  await expect(sprintRows).toHaveText([/PRM-4/, /PRM-5/]);

  await sprint.getByRole('button', { name: 'Начать спринт' }).click();
  const start = page.getByRole('dialog', { name: 'Начать «Спринт 1»' });
  await expect(start.getByText('2 задачи · 8 SP')).toBeVisible();
  await start.getByLabel('Цель спринта').fill('Открыть запись на занятия');
  await start.getByRole('button', { name: 'Начать спринт' }).click();
  await expect(start).toBeHidden();

  await page.reload();
  await expect(sprint.getByText('Активный')).toBeVisible();
  await expect(sprint.getByText('Открыть запись на занятия')).toBeVisible();
  await expect(sprintRows).toHaveText([/PRM-4/, /PRM-5/]);
  await expect(backlogRows).toHaveCount(13);
});

test('the home of an organization shows nothing of another organization of the same user', async ({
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
  const beta = await createOrganization(anna, 'Beta');
  for (const [organization, key, name] of [
    [acme, 'TKT', 'Takt'],
    [beta, 'BET', 'Bet'],
  ] as const) {
    const project = await createProject(anna, organization, { name, key });
    const issue = await createIssue(anna, organization, project, {
      type: 'task',
      title: `Задача ${key}`,
    });
    const sprintId = await createSprint(anna, organization, project, 'Спринт 1', SPRINT_DATES);
    await moveIssue(anna, organization, project, issue.id, sprintId);
    await startSprint(anna, organization, project, sprintId, {
      goal: `Цель ${key}`,
      ...SPRINT_DATES,
    });
    await updateIssue(anna, organization, project, issue.key, {
      assigneeId: await assigneeIdOf(anna, organization, project, 'Анна'),
    });
  }

  const base = `${BACKEND_URL}/api/organizations/${acme.id}`;
  const issues = await anna.api.get(`${base}/my-issues`);
  expect(issues.status()).toBe(200);
  expect(await issues.json()).toMatchObject({ issues: [{ key: 'TKT-1' }] });
  const sprints = await anna.api.get(`${base}/active-sprints`);
  expect(sprints.status()).toBe(200);
  expect(await sprints.json()).toMatchObject({ sprints: [{ project: { key: 'TKT' } }] });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(myIssues(page).getByRole('listitem')).toHaveText([/TKT-1/]);
  await expect(activeSprints(page).getByRole('listitem')).toHaveText([/Цель TKT/]);
  await expect(page.getByRole('main')).not.toContainText('BET');
});

test('a member outside the project sees its sprint without issues and gets 404 for another organization', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Первая' });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_DATES);
  await moveIssue(anna, acme, takt, issue.id, sprintId);
  await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
  // The issue has an assignee, so an empty list of Gleb is not an empty organization.
  await updateIssue(anna, acme, takt, issue.key, {
    assigneeId: await assigneeIdOf(anna, acme, takt, 'Анна'),
  });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const base = `${BACKEND_URL}/api/organizations/${acme.id}`;
  const issues = await gleb.api.get(`${base}/my-issues`);
  expect(issues.status()).toBe(200);
  expect(await issues.json()).toEqual({ issues: [] });
  const sprints = await gleb.api.get(`${base}/active-sprints`);
  expect(sprints.status()).toBe(200);
  expect(await sprints.json()).toMatchObject({
    sprints: [{ project: { key: 'TKT' }, sprint: { name: 'Спринт 1' } }],
  });

  for (const path of ['my-issues', 'active-sprints']) {
    const foreign = await gleb.api.get(`${BACKEND_URL}/api/organizations/${beta.id}/${path}`);
    expect(foreign.status(), path).toBe(404);
    expect(await foreign.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  }

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(myIssues(page).getByText('Незакрытых задач нет')).toBeVisible();
  await expect(activeSprints(page).getByRole('link', { name: 'TKT Спринт 1' })).toBeVisible();
});
