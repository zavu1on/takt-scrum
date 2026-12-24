import type { Page } from '@playwright/test';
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

/** Creates a planned sprint through the API. The dates are fixed in the future, planning does not use them. */
async function createSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  name: string,
) {
  const response = await account.api.post(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/sprints`,
    {
      headers: { Origin: APP_ORIGIN },
      data: { name, startDate: '2030-01-01', endDate: '2030-01-14' },
    },
  );
  expect(response.status(), 'sprint was not created').toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Puts an issue into a sprint (or the backlog when `sprintId` is null) after another issue, or first. */
async function moveIssue(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issueId: string,
  sprintId: string | null,
  afterIssueId: string | null = null,
) {
  const response = await account.api.put(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/issues/${issueId}/backlog-position`,
    { headers: { Origin: APP_ORIGIN }, data: { sprintId, afterIssueId } },
  );
  expect(response.status(), 'issue was not moved').toBe(204);
}

/** Drags a handle into the middle of the target with real mouse events: dnd-kit needs several moves. */
async function dragHandleInto(page: Page, handleName: string, target: ReturnType<Page['locator']>) {
  const handle = page.getByRole('button', { name: handleName });
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  const endX = to.x + to.width / 2;
  const endY = to.y + to.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const steps = 15;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      startX + ((endX - startX) * i) / steps,
      startY + ((endY - startY) * i) / steps,
    );
  }
  await page.mouse.up();
}

/**
 * Opens the row menu from the keyboard. The open card is a sheet on the right edge that covers the
 * menu buttons of the rows, so a mouse click cannot reach them, but the sheet is not modal.
 */
async function openRowMenu(page: Page, issueKey: string) {
  await page.getByRole('button', { name: `Действия с задачей ${issueKey}` }).focus();
  await page.keyboard.press('Enter');
}

async function setUpPlanning(fixtures: {
  createAccount: (name?: string) => Promise<Account>;
  verifyEmail: (account: Account) => Promise<void>;
  createOrganization: (account: Account, name: string) => Promise<OrganizationSummary>;
  createProject: (
    account: Account,
    organization: OrganizationSummary,
    project: { name: string; key: string },
  ) => Promise<ProjectSummary>;
  createIssue: (
    account: Account,
    organization: OrganizationSummary,
    project: ProjectSummary,
    issue: { type: 'task'; title: string; storyPoints?: number },
  ) => Promise<{ id: string }>;
}) {
  const anna = await fixtures.createAccount('Анна');
  await fixtures.verifyEmail(anna);
  const acme = await fixtures.createOrganization(anna, 'Acme');
  const takt = await fixtures.createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const issue1 = await fixtures.createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Первая',
    storyPoints: 3,
  });
  const issue2 = await fixtures.createIssue(anna, acme, takt, { type: 'task', title: 'Вторая' });
  const issue3 = await fixtures.createIssue(anna, acme, takt, { type: 'task', title: 'Третья' });
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1');
  return { anna, acme, takt, issue1, issue2, issue3, sprintId };
}

test('lead drags issues between the backlog and a sprint and reorders them with the keyboard', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const { anna, acme, takt, issue1, issue2, sprintId } = await setUpPlanning({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
    createIssue,
  });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const sprint = page.getByRole('region', { name: /^Спринт 1 / });
  const sprintRows = page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem');
  const backlogRows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(backlogRows).toHaveCount(3);
  await expect(sprint.getByText('0 задач · 0 SP')).toBeVisible();
  await expect(sprint.getByText('Velocity')).toHaveCount(0);

  const dropped = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().includes('/backlog-position'),
  );
  await dragHandleInto(page, 'Переместить TKT-1', sprint.getByText('В спринте пока нет задач'));
  expect((await dropped).status()).toBe(204);
  await expect(sprintRows).toHaveText([/TKT-1/]);
  await expect(sprint.getByText('1 задача · 3 SP')).toBeVisible();
  await expect(backlogRows).toHaveText([/TKT-2/, /TKT-3/]);
  await expect(sprint.getByText('Velocity')).toHaveCount(0);

  await page.reload();
  await expect(sprintRows).toHaveText([/TKT-1/]);
  await expect(backlogRows).toHaveText([/TKT-2/, /TKT-3/]);
  await expect(page.getByRole('region', { name: /^Спринт 1 / }).getByText('Velocity')).toHaveCount(
    0,
  );

  await moveIssue(anna, acme, takt, issue2.id, sprintId, issue1.id);
  await page.reload();
  await expect(sprintRows).toHaveText([/TKT-1/, /TKT-2/]);
  await expect(backlogRows).toHaveText([/TKT-3/]);

  await sprintRows.filter({ hasText: 'TKT-2' }).focus();
  const reranked = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().includes('/backlog-position'),
  );
  await page.keyboard.press('Alt+ArrowUp');
  await expect(sprintRows).toHaveText([/TKT-2/, /TKT-1/]);
  await expect(sprintRows.filter({ hasText: 'TKT-2' })).toBeFocused();
  expect((await reranked).status()).toBe(204);
  await page.reload();
  await expect(sprintRows).toHaveText([/TKT-2/, /TKT-1/]);

  await page.getByRole('button', { name: 'Переместить TKT-1' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('status').filter({ hasText: 'TKT-1' })).toHaveText(/позицию 2 из 2/);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('status').filter({ hasText: 'TKT-1' })).toHaveText(
    /«Бэклог» на позицию 1 из 2/,
  );
  const returned = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().includes('/backlog-position'),
  );
  await page.keyboard.press('Space');
  expect((await returned).status()).toBe(204);
  await expect(backlogRows).toHaveText([/TKT-1/, /TKT-3/]);
  await expect(sprintRows).toHaveText([/TKT-2/]);
  await page.reload();
  await expect(backlogRows).toHaveText([/TKT-1/, /TKT-3/]);
  await expect(sprintRows).toHaveText([/TKT-2/]);
});

test('lead moves an issue with the row menu while its card is open', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const { anna, acme, takt, issue1, sprintId } = await setUpPlanning({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
    createIssue,
  });
  await moveIssue(anna, acme, takt, issue1.id, sprintId);
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-3`);

  const card = page.getByRole('dialog');
  const sprintRows = page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem');
  const backlogRows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(card.getByRole('heading', { name: 'Третья' })).toBeVisible();
  await expect(card.getByText('Не в спринте')).toBeVisible();
  await expect(sprintRows).toHaveText([/TKT-1/]);

  await openRowMenu(page, 'TKT-3');
  await page.getByRole('menuitem', { name: 'Переместить в «Спринт 1»' }).click();
  await expect(sprintRows).toHaveText([/TKT-1/, /TKT-3/]);
  await expect(backlogRows).toHaveText([/TKT-2/]);
  await expect(card.getByText('Спринт 1', { exact: true })).toBeVisible();

  await openRowMenu(page, 'TKT-3');
  await page.getByRole('menuitem', { name: 'Переместить в бэклог' }).click();
  await expect(backlogRows).toHaveText([/TKT-3/, /TKT-2/]);
  await expect(sprintRows).toHaveText([/TKT-1/]);
  await expect(card.getByText('Не в спринте')).toBeVisible();
});

test('developer without sprint management moves an issue into a sprint from the row menu', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  inviteMembers,
  addProjectMember,
}) => {
  const { anna, acme, takt } = await setUpPlanning({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
    createIssue,
  });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
    scrumRole: 'developer',
  });
  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const sprintRows = page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem');
  await expect(page.getByRole('region', { name: /^Спринт 1 / })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Создать спринт' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Действия с задачей TKT-1' }).click();
  await page.getByRole('menuitem', { name: 'Переместить в «Спринт 1»' }).click();
  await expect(sprintRows).toHaveText([/TKT-1/]);
  await page.reload();
  await expect(sprintRows).toHaveText([/TKT-1/]);
});
