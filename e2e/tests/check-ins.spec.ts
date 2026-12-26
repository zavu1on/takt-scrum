import type { APIRequestContext, Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { cardIn, createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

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
  // Nothing is done on the sixth of the ten working days, and there is no check-in yet.
  const lowPulse = 'Пульс: 59 из 100 · Сбивка';
  await expect(taktCard.getByText(lowPulse, { exact: true })).toBeVisible();
  await expect(webCard.getByText(lowPulse, { exact: true })).toBeVisible();
  // A reload would drop this mark from the window.
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));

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
  await expect(taktCard.getByText('Пульс: 65 из 100 · Сбивка', { exact: true })).toBeVisible();
  await expect(webCard.getByText(lowPulse, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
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

interface Team {
  anna: Account;
  boris: Account;
  acme: OrganizationSummary;
  takt: ProjectSummary;
  /** Anna with an API context whose requests happen at `SETUP`. */
  setup: Account;
}

/** Acme in Moscow with the project TKT, its Lead Anna and its Member Boris. */
const teamTest = test.extend<{ team: Team }>({
  team: async (
    {
      playwright,
      createAccount,
      verifyEmail,
      createOrganization,
      inviteMembers,
      createProject,
      addProjectMember,
    },
    use,
  ) => {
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
    await use({ anna, boris, acme, takt, setup });
    await setup.api.dispose();
  },
});

/** The list of the open picker «Заблокированные задачи», which is outside the form dialog. */
const pickerList = (page: Page) => page.getByRole('listbox', { name: 'Заблокированные задачи' });
const picker = (page: Page) =>
  checkInDialog(page).getByRole('combobox', { name: 'Заблокированные задачи' });
const confirmation = (page: Page) =>
  page.getByRole('alertdialog', { name: 'Заблокировать задачи?' });

/** Chooses the issues in the picker of the open form and closes the picker. */
async function chooseIssues(page: Page, ...keys: string[]) {
  await picker(page).click();
  for (const key of keys) {
    await pickerList(page)
      .getByRole('option', { name: new RegExp(`^${key} `) })
      .click();
  }
  await page.keyboard.press('Escape');
  await expect(pickerList(page)).toHaveCount(0);
}

const sentCheckIn = (page: Page) =>
  page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/check-ins'),
  );

teamTest(
  'Boris blocks two issues from his check-in and sees the flags on the board and in the cards',
  async ({ team: { boris, acme, takt, setup }, createIssue }) => {
    const login = await createIssue(setup, acme, takt, { type: 'task', title: 'Форма входа' });
    const api = await createIssue(setup, acme, takt, { type: 'task', title: 'Описать API' });
    const ci = await createIssue(setup, acme, takt, { type: 'task', title: 'Настроить CI' });
    const keys = await createIssue(setup, acme, takt, { type: 'task', title: 'Получить ключи' });
    const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
    await moveIssue(setup, acme, takt, login.id, sprintId);
    await moveIssue(setup, acme, takt, api.id, sprintId, login.id);
    await moveIssue(setup, acme, takt, ci.id, sprintId, api.id);
    await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
    await changeStatus(setup, acme, takt, api.key, 'in_progress', SETUP);
    await changeStatus(setup, acme, takt, ci.key, 'done', SETUP);
    const blocked = await setup.api.put(`${projectUrl(acme, takt)}/issues/${api.key}/blocker`, {
      headers: { Origin: APP_ORIGIN },
      data: { reason: 'Нужны ключи', blockingIssueId: keys.id },
    });
    expect(blocked.status(), 'issue was not blocked').toBe(200);

    const page = await boris.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/board`);
    const column = (name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
    const loginCard = cardIn(column('To Do'), login.key);
    await expect(loginCard).toBeVisible();
    await expect(loginCard.getByText('Заблокировано')).toHaveCount(0);
    // From here on the page is never reloaded.
    await page.getByRole('link', { name: 'Спринт', exact: true }).click();
    await page.getByRole('button', { name: 'Чек-ин', exact: true }).click();
    const dialog = checkInDialog(page);
    await dialog.getByRole('textbox', { name: 'Что планирую' }).fill('Доделать API');
    await dialog.getByRole('textbox', { name: 'Что сделал' }).fill('Описывал API');
    await dialog.getByRole('textbox', { name: 'Блокеры' }).fill('Жду доступ к серверу');
    await dialog.getByRole('radio', { name: '4 из 5' }).check();

    await picker(page).click();
    await expect(pickerList(page).getByRole('option')).toHaveText([
      'TKT-1 Форма входа',
      /^TKT-2 Описать API\s*Заблокировано$/,
    ]);
    await page.keyboard.press('Escape');
    await chooseIssues(page, login.key, api.key);

    await dialog.getByRole('button', { name: 'Отправить' }).click();
    const confirm = confirmation(page);
    await expect(confirm.getByText('Жду доступ к серверу')).toBeVisible();
    await expect(confirm.getByRole('listitem')).toHaveText([
      'TKT-1 Форма входа',
      /^TKT-2 Описать API\s*Уже заблокирована, причина не изменится$/,
    ]);
    const sent = sentCheckIn(page);
    await confirm.getByRole('button', { name: 'Заблокировать и отправить' }).click();
    expect((await sent).status()).toBe(201);
    await expect(confirm).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Чек-ин отправлен')).toBeVisible();
    await expect(myCheckIn(page).getByRole('link')).toHaveText([
      'TKT-1 Форма входа',
      'TKT-2 Описать API',
    ]);

    await page.getByRole('link', { name: 'Доска', exact: true }).click();
    await expect(loginCard.getByText('Заблокировано')).toBeVisible();

    await loginCard.click();
    const card = page.getByRole('dialog');
    const banner = card.getByRole('region', { name: 'Заблокировано' });
    await expect(banner).toContainText('Жду доступ к серверу');
    await expect(banner.getByRole('link', { name: /^Блокирующая задача/ })).toHaveCount(0);
    await card.getByRole('tab', { name: 'История' }).click();
    const loginBlocks = card.getByRole('listitem').filter({ hasText: 'Заблокировано:' });
    await expect(loginBlocks).toHaveCount(1);
    await expect(loginBlocks).toContainText('Заблокировано: Жду доступ к серверу');
    await expect(loginBlocks).toContainText('Борис');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);

    await cardIn(column('In Progress'), api.key).click();
    await expect(banner).toContainText('Нужны ключи');
    await expect(banner).not.toContainText('Жду доступ к серверу');
    await expect(
      banner.getByRole('link', { name: 'Блокирующая задача: TKT-4 Получить ключи' }),
    ).toBeVisible();
    await card.getByRole('tab', { name: 'История' }).click();
    const apiBlocks = card.getByRole('listitem').filter({ hasText: 'Заблокировано:' });
    await expect(apiBlocks).toHaveCount(1);
    await expect(apiBlocks).toContainText('Заблокировано: Нужны ключи');
    await expect(apiBlocks).toContainText('Анна');
    await page.keyboard.press('Escape');
    await expect(card).toHaveCount(0);

    await page.getByRole('link', { name: 'Спринт', exact: true }).click();
    await myCheckIn(page).getByRole('link', { name: 'TKT-1 Форма входа' }).click();
    await expect(card.getByRole('heading', { name: 'Форма входа' })).toBeVisible();
    await expect(page).toHaveURL(/\/issues\/TKT-1$/);
  },
);

teamTest(
  'Boris keeps his answers when Anna takes a chosen issue out of the sprint, and sends again',
  async ({ team: { anna, boris, acme, takt, setup }, createIssue }) => {
    const login = await createIssue(setup, acme, takt, { type: 'task', title: 'Форма входа' });
    const api = await createIssue(setup, acme, takt, { type: 'task', title: 'Описать API' });
    const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
    await moveIssue(setup, acme, takt, login.id, sprintId);
    await moveIssue(setup, acme, takt, api.id, sprintId, login.id);
    await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });

    const page = await boris.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    await page.getByRole('button', { name: 'Чек-ин', exact: true }).click();
    const dialog = checkInDialog(page);
    const done = dialog.getByRole('textbox', { name: 'Что сделал' });
    const plan = dialog.getByRole('textbox', { name: 'Что планирую' });
    const blockers = dialog.getByRole('textbox', { name: 'Блокеры' });
    const confidence = dialog.getByRole('radio', { name: '2 из 5' });
    await done.fill('Описывал API');
    await plan.fill('Доделать API');
    await blockers.fill('Жду доступ к серверу');
    await confidence.check();
    await chooseIssues(page, login.key, api.key);

    await moveIssue(anna, acme, takt, api.id, null);

    await dialog.getByRole('button', { name: 'Отправить' }).click();
    const submit = confirmation(page).getByRole('button', { name: 'Заблокировать и отправить' });
    const refused = sentCheckIn(page);
    await submit.click();
    const refusal = await refused;
    expect(refusal.status()).toBe(409);
    expect(await refusal.json()).toMatchObject({ code: 'CHECK_IN_ISSUES_UNAVAILABLE' });

    await expect(confirmation(page)).toHaveCount(0);
    await expect(dialog.getByRole('alert')).toHaveText(
      'Эти задачи больше нельзя заблокировать: TKT-2. Проверьте форму и отправьте её ещё раз',
    );
    await expect(done).toHaveValue('Описывал API');
    await expect(plan).toHaveValue('Доделать API');
    await expect(blockers).toHaveValue('Жду доступ к серверу');
    await expect(confidence).toBeChecked();
    await expect(dialog.getByRole('button', { name: /^Убрать / })).toHaveCount(1);
    await expect(dialog.getByRole('button', { name: 'Убрать TKT-1' })).toBeVisible();
    await picker(page).click();
    await expect(pickerList(page).getByRole('option')).toHaveText(['TKT-1 Форма входа']);
    await page.keyboard.press('Escape');

    const issueUrl = (key: string) => `${projectUrl(acme, takt)}/issues/${key}`;
    const mineUrl = `${checkInsUrl(acme, takt, sprintId)}/mine`;
    for (const key of [login.key, api.key]) {
      const issue = await boris.api.get(issueUrl(key));
      expect(await issue.json()).toMatchObject({ key, blocker: null });
    }
    const nothing = await boris.api.get(mineUrl);
    expect(await nothing.json()).toEqual({ canCheckIn: true, checkIn: null });

    await dialog.getByRole('button', { name: 'Отправить' }).click();
    await expect(confirmation(page).getByRole('listitem')).toHaveText(['TKT-1 Форма входа']);
    const accepted = sentCheckIn(page);
    await submit.click();
    expect((await accepted).status()).toBe(201);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Чек-ин отправлен')).toBeVisible();
    await expect(myCheckIn(page).getByRole('link')).toHaveText(['TKT-1 Форма входа']);
    const flagged = await boris.api.get(issueUrl(login.key));
    expect(await flagged.json()).toMatchObject({ blocker: { reason: 'Жду доступ к серверу' } });
    const free = await boris.api.get(issueUrl(api.key));
    expect(await free.json()).toMatchObject({ blocker: null });
  },
);

// Friday before the Monday under test, 12:00 in Moscow.
const FRIDAY = '2027-01-08T09:00:00Z';

/** Sends a check-in as the account at the given moment through the API. */
async function sendCheckIn(
  account: Account,
  url: string,
  at: string,
  answers: { doneText: string; planText: string; blockersText: string | null; confidence: number },
) {
  const response = await account.api.post(url, {
    headers: { Origin: APP_ORIGIN, 'X-Takt-Now': at },
    data: answers,
  });
  expect(response.status(), 'check-in was not sent').toBe(201);
}

const digestOf = (page: Page) => page.getByRole('region', { name: 'Дайджест команды' });
/** The people who have not checked in. Each item starts with the initials of the avatar. */
const missingIn = (page: Page) =>
  digestOf(page).getByRole('list', { name: 'Ещё не прошли' }).getByRole('listitem');
const trendIn = (page: Page) =>
  digestOf(page).getByRole('list', { name: 'Уверенность по дням' }).getByRole('listitem');
/** The button that opens and closes the answers of the person. */
const rowButton = (page: Page, name: string) =>
  digestOf(page).getByRole('button', { name: new RegExp(`^${name} `) });

teamTest(
  'Boris joins the digest on Monday without a reload, and Viewer Gleb reads his answers',
  async ({
    team: { anna, boris, acme, takt, setup },
    createAccount,
    verifyEmail,
    inviteMembers,
    addProjectMember,
    createIssue,
  }) => {
    const vera = await createAccount('Вера');
    await verifyEmail(vera);
    await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, vera),
      role: 'member',
    });
    const gleb = await createAccount('Глеб');
    await verifyEmail(gleb);
    await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

    const login = await createIssue(setup, acme, takt, { type: 'task', title: 'Форма входа' });
    const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
    await moveIssue(setup, acme, takt, login.id, sprintId);
    await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
    const checkIns = checkInsUrl(acme, takt, sprintId);
    await sendCheckIn(boris, checkIns, FRIDAY, { ...CHECK_IN, confidence: 3 });
    await sendCheckIn(anna, checkIns, MONDAY, {
      doneText: 'Настроила CI',
      planText: 'Описать API',
      blockersText: null,
      confidence: 5,
    });

    const page = await boris.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    const digest = digestOf(page);
    await expect(digest.getByText('Прошли чек-ин: 1 из 3')).toBeVisible();
    await expect(digest.getByText('Средняя уверенность: 5,0 из 5')).toBeVisible();
    await expect(missingIn(page)).toHaveText([/Борис$/, /Вера$/]);
    await expect(rowButton(page, 'Борис')).toHaveCount(0);
    await expect(trendIn(page)).toHaveText([/^8 янв\.\s*3,0$/, /^11 янв\.\s*5,0$/]);

    // From here on the page is never reloaded.
    await page.getByRole('button', { name: 'Чек-ин', exact: true }).click();
    const dialog = checkInDialog(page);
    await dialog.getByRole('textbox', { name: 'Что сделал' }).fill('Описывал API');
    await dialog.getByRole('textbox', { name: 'Что планирую' }).fill('Доделать API');
    await dialog.getByRole('textbox', { name: 'Блокеры' }).fill('Жду доступ к серверу');
    await dialog.getByRole('radio', { name: '4 из 5' }).check();
    await chooseIssues(page, login.key);
    await dialog.getByRole('button', { name: 'Отправить' }).click();
    const sent = sentCheckIn(page);
    await confirmation(page).getByRole('button', { name: 'Заблокировать и отправить' }).click();
    expect((await sent).status()).toBe(201);
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await expect(digest.getByText('Прошли чек-ин: 2 из 3')).toBeVisible();
    await expect(digest.getByText('Средняя уверенность: 4,5 из 5')).toBeVisible();
    await expect(rowButton(page, 'Борис')).toBeVisible();
    await expect(missingIn(page)).toHaveText([/Вера$/]);
    await expect(trendIn(page)).toHaveText([/^8 янв\.\s*3,0$/, /^11 янв\.\s*4,5$/]);

    const annaPage = await anna.openPage();
    await annaPage.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    await expect(digestOf(annaPage).getByText('Прошли чек-ин: 2 из 3')).toBeVisible();
    await expect(digestOf(annaPage).getByText('Средняя уверенность: 4,5 из 5')).toBeVisible();
    await expect(rowButton(annaPage, 'Анна')).toBeVisible();
    await expect(rowButton(annaPage, 'Борис')).toBeVisible();
    await expect(missingIn(annaPage)).toHaveText([/Вера$/]);
    await expect(myCheckIn(annaPage).getByRole('definition')).toHaveText([
      'Настроила CI',
      'Описать API',
      'Блокеров нет',
      '😄 5 из 5',
    ]);

    const glebPage = await gleb.openPage();
    await glebPage.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    const seen = digestOf(glebPage);
    await expect(seen.getByText('Прошли чек-ин: 2 из 3')).toBeVisible();
    await expect(seen.getByText('Средняя уверенность: 4,5 из 5')).toBeVisible();
    await expect(trendIn(glebPage)).toHaveText([/^8 янв\.\s*3,0$/, /^11 янв\.\s*4,5$/]);
    await expect(myCheckIn(glebPage)).toHaveCount(0);

    const borisRow = rowButton(glebPage, 'Борис');
    const annaRow = rowButton(glebPage, 'Анна');
    await expect(borisRow).toHaveAccessibleName(/4 из 5.*Есть блокеры/);
    await expect(annaRow).toHaveAccessibleName(/5 из 5/);
    await expect(annaRow).not.toHaveAccessibleName(/Есть блокеры/);
    await expect(borisRow).toHaveAttribute('aria-expanded', 'false');
    await expect(annaRow).toHaveAttribute('aria-expanded', 'false');
    await expect(seen.getByRole('definition')).toHaveCount(0);

    await borisRow.click();
    await expect(borisRow).toHaveAttribute('aria-expanded', 'true');
    await expect(annaRow).toHaveAttribute('aria-expanded', 'false');
    // Only the open row has answers, so all of them are the answers of Boris.
    await expect(seen.getByRole('definition')).toHaveText([
      'Описывал API',
      'Доделать API',
      'Жду доступ к серверу',
      'TKT-1 Форма входа',
      '🙂 4 из 5',
    ]);
    await expect(seen.getByRole('link', { name: 'TKT-1 Форма входа' })).toHaveAttribute(
      'href',
      /\/issues\/TKT-1$/,
    );

    const read = await gleb.api.get(checkIns);
    expect(read.status()).toBe(200);
    expect(await read.json()).toMatchObject({
      date: '2027-01-11',
      checkIns: expect.arrayContaining([
        expect.objectContaining({
          author: expect.objectContaining({ name: 'Борис' }),
          checkIn: expect.objectContaining({
            doneText: 'Описывал API',
            planText: 'Доделать API',
            blockersText: 'Жду доступ к серверу',
            confidence: 4,
            linkedIssues: [{ id: login.id, key: login.key, title: 'Форма входа' }],
          }),
        }),
      ]),
    });
  },
);

teamTest.describe('the digest on Sunday', () => {
  // 12:00 in Moscow.
  teamTest.use({ now: '2027-01-10T09:00:00Z' });

  teamTest(
    'Anna sees that the day is not a working one, and the trend with Friday',
    async ({ team: { anna, boris, acme, takt, setup }, createIssue }) => {
      const issue = await createIssue(setup, acme, takt, { type: 'task', title: 'Первая' });
      const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
      await moveIssue(setup, acme, takt, issue.id, sprintId);
      await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
      const checkIns = checkInsUrl(acme, takt, sprintId);
      await sendCheckIn(boris, checkIns, FRIDAY, { ...CHECK_IN, confidence: 4 });

      const page = await anna.openPage();
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const digest = digestOf(page);
      await expect(digest.getByText('Сегодня нерабочий день')).toBeVisible();
      await expect(trendIn(page)).toHaveText([/^8 янв\.\s*4,0$/]);
      await expect(digest.getByText(/Прошли чек-ин/)).toHaveCount(0);
      await expect(digest.getByText(/Средняя уверенность/)).toHaveCount(0);
      await expect(digest.getByRole('list', { name: 'Ещё не прошли' })).toHaveCount(0);
      // The trend is the only list, and there are no rows to open.
      await expect(digest.getByRole('list')).toHaveCount(1);
      await expect(digest.getByRole('button')).toHaveCount(0);

      const read = await anna.api.get(checkIns);
      expect(read.status()).toBe(200);
      expect(await read.json()).toEqual({
        date: '2027-01-10',
        isWorkingDay: false,
        checkIns: [],
        missing: [],
        averageConfidence: null,
        trend: [{ date: '2027-01-08', averageConfidence: 4 }],
      });
    },
  );
});
