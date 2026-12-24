import type { APIRequestContext, Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// Monday, 10:00 in Moscow.
const MONDAY = '2027-01-11T07:00:00Z';
// The history of an issue never goes back in time, so the data is prepared before the days under test.
const SETUP = '2027-01-04T07:00:00Z';
const SPRINT_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

test.use({ now: MONDAY });

async function setTimezone(account: Account, organization: OrganizationSummary) {
  const response = await account.api.patch(`${BACKEND_URL}/api/organizations/${organization.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), 'timezone was not set').toBe(true);
}

/** The same user with an API context whose requests happen at `SETUP`. */
async function atSetupTime(
  account: Account,
  newContext: (options: {
    storageState: Awaited<ReturnType<APIRequestContext['storageState']>>;
    extraHTTPHeaders: Record<string, string>;
  }) => Promise<APIRequestContext>,
): Promise<Account> {
  const api = await newContext({
    storageState: await account.api.storageState(),
    extraHTTPHeaders: { 'X-Takt-Now': SETUP },
  });
  return { ...account, api };
}

/** Changes the status of an issue as the account at the given moment. */
async function changeStatus(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issueKey: string,
  status: 'in_progress' | 'done',
  at: string,
) {
  const response = await account.api.patch(
    `${projectUrl(organization, project)}/issues/${issueKey}`,
    { headers: { Origin: APP_ORIGIN, 'X-Takt-Now': at }, data: { status } },
  );
  expect(response.status(), 'status was not changed').toBe(200);
}

const myCheckIn = (page: Page) => page.getByRole('region', { name: 'Мой чек-ин' });
const checkInDialog = (page: Page) => page.getByRole('dialog', { name: 'Чек-ин' });

test('Boris checks in on Monday with the issues of Friday and sees his answers instead of the button', async ({
  playwright,
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  addProjectMember,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  await joinOrganization(boris, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, boris),
    role: 'member',
  });

  const setup = await atSetupTime(anna, (options) => playwright.request.newContext(options));
  const login = await createIssue(setup, acme, takt, { type: 'task', title: 'Форма входа' });
  const api = await createIssue(setup, acme, takt, { type: 'task', title: 'Описать API' });
  const ci = await createIssue(setup, acme, takt, { type: 'task', title: 'Настроить CI' });
  const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
  await moveIssue(setup, acme, takt, login.id, sprintId);
  await moveIssue(setup, acme, takt, api.id, sprintId, login.id);
  await moveIssue(setup, acme, takt, ci.id, sprintId, api.id);
  await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
  await setup.api.dispose();

  // Friday, then Saturday.
  await changeStatus(boris, acme, takt, api.key, 'in_progress', '2027-01-08T09:00:00Z');
  await changeStatus(boris, acme, takt, login.key, 'done', '2027-01-08T12:00:00Z');
  await changeStatus(boris, acme, takt, ci.key, 'in_progress', '2027-01-09T09:00:00Z');

  const page = await boris.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
  const button = page.getByRole('button', { name: 'Чек-ин', exact: true });
  await expect(button).toBeVisible();
  await expect(myCheckIn(page)).toHaveCount(0);

  await button.click();
  const dialog = checkInDialog(page);
  const done = dialog.getByRole('textbox', { name: 'Что сделал' });
  await expect(done).toHaveValue('TKT-2 Описать API (In Progress)\nTKT-1 Форма входа (Done)');
  const plan = dialog.getByRole('textbox', { name: 'Что планирую' });
  const blockers = dialog.getByRole('textbox', { name: 'Блокеры' });
  await expect(plan).toBeVisible();
  await expect(blockers).toBeVisible();
  const scale = dialog.getByRole('radiogroup', { name: 'Уверенность в спринте' });
  await expect(scale.getByRole('radio')).toHaveCount(5);
  await expect(scale.getByRole('radio', { checked: true })).toHaveCount(0);

  await done.press('Control+End');
  await done.press('Enter');
  await done.pressSequentially('Помог Анне с тестами');
  await plan.fill('Доделать API');
  await blockers.fill('Жду доступ к серверу');
  await scale.getByRole('radio', { name: '4 из 5' }).check();

  const answers = {
    doneText: 'TKT-2 Описать API (In Progress)\nTKT-1 Форма входа (Done)\nПомог Анне с тестами',
    planText: 'Доделать API',
    blockersText: 'Жду доступ к серверу',
    confidence: 4,
  };
  const sent = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/check-ins'),
  );
  await dialog.getByRole('button', { name: 'Отправить' }).click();
  const response = await sent;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ ...answers, date: '2027-01-11' });

  const shown = [answers.doneText, answers.planText, answers.blockersText, '🙂 4 из 5'];
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText('Чек-ин отправлен')).toBeVisible();
  await expect(button).toHaveCount(0);
  await expect(myCheckIn(page).getByRole('definition')).toHaveText(shown);

  await page.reload();
  await expect(myCheckIn(page).getByRole('definition')).toHaveText(shown);
  await expect(button).toHaveCount(0);
});

test('Anna checks in from the home in one of her two sprints and sees her answers on its page', async ({
  playwright,
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const setup = await atSetupTime(anna, (options) => playwright.request.newContext(options));
  const sprintIds: Record<string, string> = {};
  for (const [key, name] of [
    ['TKT', 'Takt'],
    ['WEB', 'Web'],
  ] as const) {
    const project = await createProject(anna, acme, { name, key });
    const issue = await createIssue(setup, acme, project, { type: 'task', title: `Задача ${key}` });
    const sprintId = await createSprint(setup, acme, project, 'Спринт 1', SPRINT_DATES);
    await moveIssue(setup, acme, project, issue.id, sprintId);
    await startSprint(setup, acme, project, sprintId, { goal: `Цель ${key}`, ...SPRINT_DATES });
    sprintIds[key] = sprintId;
  }
  await setup.api.dispose();

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  const cards = page.getByRole('region', { name: 'Активные спринты' }).getByRole('listitem');
  const taktCard = cards.filter({ has: page.getByRole('link', { name: 'TKT Спринт 1' }) });
  const webCard = cards.filter({ has: page.getByRole('link', { name: 'WEB Спринт 1' }) });
  const taktButton = taktCard.getByRole('button', { name: 'Чек-ин: TKT, Спринт 1' });
  const webButton = webCard.getByRole('button', { name: 'Чек-ин: WEB, Спринт 1' });
  await expect(webButton).toBeVisible();

  await taktButton.click();
  const dialog = checkInDialog(page);
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await dialog.getByRole('textbox', { name: 'Что сделал' }).fill('Настроила CI');
  await dialog.getByRole('textbox', { name: 'Что планирую' }).fill('Описать API');
  await dialog.getByRole('radio', { name: '5 из 5' }).check();
  await dialog.getByRole('button', { name: 'Отправить' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(taktCard.getByText('Чек-ин пройден')).toBeVisible();
  await expect(taktButton).toHaveCount(0);
  await expect(webButton).toBeVisible();
  await expect(webCard.getByText('Чек-ин пройден')).toHaveCount(0);
  await expect(page).toHaveURL(`/o/${acme.slug}`);

  const today = await anna.api.get(`${BACKEND_URL}/api/organizations/${acme.id}/check-ins/today`);
  expect(today.status()).toBe(200);
  const { sprints } = (await today.json()) as { sprints: unknown[] };
  expect(sprints).toHaveLength(2);
  expect(sprints).toEqual(
    expect.arrayContaining([
      { sprintId: sprintIds.TKT, state: 'sent' },
      { sprintId: sprintIds.WEB, state: 'available' },
    ]),
  );

  await taktCard.getByRole('link', { name: 'TKT Спринт 1' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(myCheckIn(page).getByRole('definition')).toHaveText([
    'Настроила CI',
    'Описать API',
    'Блокеров нет',
    '😄 5 из 5',
  ]);
  await expect(page.getByRole('button', { name: 'Чек-ин', exact: true })).toHaveCount(0);
});

const CHECK_IN = {
  doneText: 'Сделал',
  planText: 'Сделаю',
  blockersText: null,
  confidence: 3,
};

const checkInsUrl = (
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintId: string,
) => `${projectUrl(organization, project)}/sprints/${sprintId}/check-ins`;

const homeCard = (page: Page) =>
  page
    .getByRole('region', { name: 'Активные спринты' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'TKT Спринт 1' }) });

/** Opens the page and waits until the answer about today's check-ins has arrived. */
async function gotoAndWaitFor(page: Page, path: string, apiPathEnd: string) {
  const answer = page.waitForResponse((response) => response.url().endsWith(apiPathEnd));
  await page.goto(path);
  return (await (await answer).json()) as unknown;
}

test('Gleb outside the project cannot check in, Admin Vera can, and Olga outside Acme finds nothing', async ({
  playwright,
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  addProjectMember,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await setTimezone(anna, acme);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails, 'admin'));
  const olga = await createAccount('Ольга');
  await verifyEmail(olga);

  const setup = await atSetupTime(anna, (options) => playwright.request.newContext(options));
  const issue = await createIssue(setup, acme, takt, { type: 'task', title: 'Первая' });
  const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
  await moveIssue(setup, acme, takt, issue.id, sprintId);
  await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
  await setup.api.dispose();

  const glebPage = await gleb.openPage();
  await glebPage.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(glebPage.getByRole('link', { name: 'Открыть доску' })).toBeVisible();
  await expect(glebPage.getByRole('button', { name: 'Чек-ин' })).toHaveCount(0);
  await expect(myCheckIn(glebPage)).toHaveCount(0);

  await gotoAndWaitFor(glebPage, `/o/${acme.slug}`, '/check-ins/today');
  await expect(homeCard(glebPage)).toBeVisible();
  await expect(homeCard(glebPage).getByRole('button', { name: /Чек-ин/ })).toHaveCount(0);
  await expect(homeCard(glebPage).getByText('Чек-ин пройден')).toHaveCount(0);

  const checkIns = checkInsUrl(acme, takt, sprintId);
  const refused = [
    await gleb.api.post(checkIns, { headers: { Origin: APP_ORIGIN }, data: CHECK_IN }),
    await gleb.api.get(`${checkIns}/mine`),
    await gleb.api.get(`${checkIns}/draft`),
  ];
  for (const response of refused) {
    expect(response.status(), response.url()).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'FORBIDDEN_PROJECT_ROLE' });
  }

  const veraPage = await vera.openPage();
  await veraPage.goto(`/o/${acme.slug}`);
  await expect(
    homeCard(veraPage).getByRole('button', { name: 'Чек-ин: TKT, Спринт 1' }),
  ).toBeVisible();

  const foreign = [
    await olga.api.post(checkIns, { headers: { Origin: APP_ORIGIN }, data: CHECK_IN }),
    await olga.api.get(`${checkIns}/mine`),
    await olga.api.get(`${checkIns}/draft`),
    await olga.api.get(`${BACKEND_URL}/api/organizations/${acme.id}/check-ins/today`),
  ];
  for (const response of foreign) {
    expect(response.status(), response.url()).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  }

  // Only a user with the permission can read their check-in, so Gleb joins the project to see
  // that his refused request has saved nothing.
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, gleb),
    role: 'member',
  });
  const mine = await gleb.api.get(`${checkIns}/mine`);
  expect(await mine.json()).toEqual({ canCheckIn: true, checkIn: null });
});

test.describe('on Sunday', () => {
  // 12:00 in Moscow.
  test.use({ now: '2027-01-10T09:00:00Z' });

  test('Anna has no check-in button and the API refuses her answers', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
    createIssue,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    await setTimezone(anna, acme);
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Первая' });
    const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_DATES);
    await moveIssue(anna, acme, takt, issue.id, sprintId);
    await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });

    const page = await anna.openPage();
    const mine = await gotoAndWaitFor(page, `/o/${acme.slug}/p/TKT/sprints/1`, '/check-ins/mine');
    expect(mine).toEqual({ canCheckIn: false, checkIn: null });
    await expect(page.getByRole('link', { name: 'Открыть доску' })).toBeVisible();
    // The skeleton of the button is gone, so the page has used the answer.
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Чек-ин' })).toHaveCount(0);
    await expect(myCheckIn(page)).toHaveCount(0);

    const today = await gotoAndWaitFor(page, `/o/${acme.slug}`, '/check-ins/today');
    expect(today).toEqual({ sprints: [] });
    await expect(homeCard(page)).toBeVisible();
    await expect(homeCard(page).getByRole('button', { name: /Чек-ин/ })).toHaveCount(0);

    const checkIns = checkInsUrl(acme, takt, sprintId);
    const response = await anna.api.post(checkIns, {
      headers: { Origin: APP_ORIGIN },
      data: CHECK_IN,
    });
    expect(response.status()).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'CHECK_IN_NOT_WORKING_DAY' });
    const saved = await anna.api.get(`${checkIns}/mine`);
    expect(await saved.json()).toEqual({ canCheckIn: false, checkIn: null });
  });
});
