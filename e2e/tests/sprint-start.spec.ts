import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** Creates a planned sprint with explicit dates through the API. */
async function createSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  name: string,
  dates: { startDate: string; endDate: string },
) {
  const response = await account.api.post(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/sprints`,
    { headers: { Origin: APP_ORIGIN }, data: { name, ...dates } },
  );
  expect(response.status(), 'sprint was not created').toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Puts an issue into a sprint after another issue, or first. */
async function moveIssue(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issueId: string,
  sprintId: string,
  afterIssueId: string | null = null,
) {
  const response = await account.api.put(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/issues/${issueId}/backlog-position`,
    { headers: { Origin: APP_ORIGIN }, data: { sprintId, afterIssueId } },
  );
  expect(response.status(), 'issue was not moved').toBe(204);
}

async function startSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprintId: string,
  body: { goal: string; startDate: string; endDate: string },
) {
  const response = await account.api.post(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/sprints/${sprintId}/start`,
    { headers: { Origin: APP_ORIGIN }, data: body },
  );
  expect(response.status(), 'sprint was not started').toBe(200);
}

const SPRINT_1_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

test('lead starts a sprint from the dialog and sees it above the planned ones', async ({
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
  const sprint1Id = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await createSprint(anna, acme, takt, 'Спринт 2', {
    startDate: '2027-01-18',
    endDate: '2027-01-31',
  });
  await moveIssue(anna, acme, takt, issue1.id, sprint1Id);
  await moveIssue(anna, acme, takt, issue2.id, sprint1Id, issue1.id);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const sprint1 = page.getByRole('region', { name: /^Спринт 1 / });
  const sprint2 = page.getByRole('region', { name: /^Спринт 2 / });

  // An empty sprint cannot be started.
  await expect(sprint2.getByRole('button', { name: 'Начать спринт' })).toBeDisabled();
  await expect(sprint2.getByText('Добавьте задачи в спринт')).toBeVisible();

  // The dialog shows the dates of the sprint and its totals.
  await sprint1.getByRole('button', { name: 'Начать спринт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Начать «Спринт 1»' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Цель спринта')).toHaveValue('');
  await expect(dialog.getByLabel('Начало')).toHaveValue('2027-01-04');
  await expect(dialog.getByLabel('Конец')).toHaveValue('2027-01-17');
  await expect(dialog.getByText('2 задачи · 8 SP')).toBeVisible();

  // An empty goal is rejected on the client.
  await dialog.getByRole('button', { name: 'Начать спринт' }).click();
  await expect(dialog.getByText('Введите цель спринта')).toBeVisible();

  await dialog.getByLabel('Цель спринта').fill('Запустить онбординг');
  await dialog.getByRole('button', { name: 'Начать спринт' }).click();
  await expect(dialog).toBeHidden();

  const sections = page.getByRole('region', { name: /^Спринт \d / });
  await expect(sections.nth(0)).toHaveAccessibleName(/^Спринт 1 /);
  await expect(sections.nth(1)).toHaveAccessibleName(/^Спринт 2 /);
  await expect(sprint1.getByText('Активный')).toBeVisible();
  await expect(sprint1.getByText('Запустить онбординг')).toBeVisible();
  await expect(sprint1.getByRole('button', { name: 'Начать спринт' })).toHaveCount(0);

  await page.reload();
  await expect(sections.nth(0)).toHaveAccessibleName(/^Спринт 1 /);
  await expect(sprint1.getByText('Активный')).toBeVisible();
  await expect(sprint1.getByText('Запустить онбординг')).toBeVisible();

  // The planned sprint cannot start while another one is active.
  await expect(sprint2.getByRole('button', { name: 'Начать спринт' })).toBeDisabled();
  await expect(sprint2.getByText('В проекте уже идёт спринт')).toBeVisible();

  // Rows of the active sprint have no handle or menu, but a click opens the card.
  await expect(page.getByRole('button', { name: 'Переместить TKT-1' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Действия с задачей TKT-1' })).toHaveCount(0);
  await page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem').first().click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Первая' })).toBeVisible();
});

test('developer sees no start button and reorders the active sprint with Alt+ArrowUp', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  inviteMembers,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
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
  const issue3 = await createIssue(anna, acme, takt, { type: 'task', title: 'Третья' });
  const sprint1Id = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  const sprint2Id = await createSprint(anna, acme, takt, 'Спринт 2', {
    startDate: '2027-01-18',
    endDate: '2027-01-31',
  });
  await moveIssue(anna, acme, takt, issue1.id, sprint1Id);
  await moveIssue(anna, acme, takt, issue2.id, sprint1Id, issue1.id);
  await moveIssue(anna, acme, takt, issue3.id, sprint2Id);
  await startSprint(anna, acme, takt, sprint1Id, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });

  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  await joinOrganization(boris, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, boris),
    role: 'member',
    scrumRole: 'developer',
  });

  const page = await boris.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const rows = page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem');
  await expect(rows).toHaveText([/TKT-1/, /TKT-2/]);
  await expect(page.getByRole('region', { name: /^Спринт 2 / })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Начать спринт' })).toHaveCount(0);

  await rows.filter({ hasText: 'TKT-2' }).focus();
  const reranked = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().includes('/backlog-position'),
  );
  await page.keyboard.press('Alt+ArrowUp');
  await expect(rows).toHaveText([/TKT-2/, /TKT-1/]);
  expect((await reranked).status()).toBe(204);

  await page.reload();
  await expect(rows).toHaveText([/TKT-2/, /TKT-1/]);
});
