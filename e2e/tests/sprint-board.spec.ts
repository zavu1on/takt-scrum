import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import type { Locator, Page } from '@playwright/test';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

const SPRINT_1_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

function projectUrl(organization: OrganizationSummary, project: ProjectSummary) {
  return `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}`;
}

/** Creates a planned sprint with explicit dates through the API. */
async function createSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  name: string,
  dates: { startDate: string; endDate: string },
) {
  const response = await account.api.post(`${projectUrl(organization, project)}/sprints`, {
    headers: { Origin: APP_ORIGIN },
    data: { name, ...dates },
  });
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
    `${projectUrl(organization, project)}/issues/${issueId}/backlog-position`,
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
    `${projectUrl(organization, project)}/sprints/${sprintId}/start`,
    { headers: { Origin: APP_ORIGIN }, data: body },
  );
  expect(response.status(), 'sprint was not started').toBe(200);
}

const cardIn = (where: Locator, key: string) =>
  where.getByRole('button', { name: new RegExp(key) });

/** Drags a card to a column with real mouse events, in steps so the 6 px threshold is passed. */
async function dragCard(page: Page, card: Locator, column: Locator) {
  const from = await card.boundingBox();
  const to = await column.boundingBox();
  expect(from, 'card has no box').not.toBeNull();
  expect(to, 'column has no box').not.toBeNull();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(from!.x + from!.width / 2 + 10, from!.y + from!.height / 2 + 10, {
    steps: 3,
  });
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 15 });
  await page.mouse.up();
}

test('lead opens the board from the backlog, moves a card across the columns and sees it in the history', async ({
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
  const patched = await anna.api.patch(`${BACKEND_URL}/api/organizations/${acme.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(patched.ok(), 'timezone was not set').toBe(true);
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });

  const issue1 = await createIssue(anna, acme, takt, {
    type: 'story',
    title: 'Форма входа',
    storyPoints: 5,
  });
  const issue2 = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает экспорт' });
  const issue3 = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Настроить CI',
    storyPoints: 3,
  });

  const members = await anna.api.get(`${projectUrl(acme, takt)}/members`);
  const annaMember = ((await members.json()) as Array<{ userId: string; name: string }>).find(
    (member) => member.name === 'Анна',
  );
  expect(annaMember, 'Anna is not a project member').toBeDefined();
  const label = await anna.api.post(`${projectUrl(acme, takt)}/labels`, {
    headers: { Origin: APP_ORIGIN },
    data: { name: 'frontend' },
  });
  expect(label.status(), 'label was not created').toBe(201);
  await updateIssue(anna, acme, takt, 'TKT-1', {
    priority: 'high',
    assigneeId: annaMember!.userId,
    labelIds: [((await label.json()) as { id: string }).id],
  });
  const blocked = await anna.api.put(`${projectUrl(acme, takt)}/issues/TKT-2/blocker`, {
    headers: { Origin: APP_ORIGIN },
    data: { reason: 'Ждём API', blockingIssueId: null },
  });
  expect(blocked.ok(), 'issue was not blocked').toBe(true);

  const sprint1Id = await createSprint(anna, acme, takt, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, takt, issue1.id, sprint1Id);
  await moveIssue(anna, acme, takt, issue2.id, sprint1Id, issue1.id);
  await moveIssue(anna, acme, takt, issue3.id, sprint1Id, issue2.id);
  await startSprint(anna, acme, takt, sprint1Id, {
    goal: 'Запустить онбординг',
    ...SPRINT_1_DATES,
  });

  const page = await anna.openPage();
  // 2027-01-11 00:30 in Moscow, but still 10 January in UTC: only the time zone of the organization gives 6 days.
  await page.clock.setFixedTime(new Date('2027-01-10T21:30:00Z'));
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
  await page.getByRole('link', { name: 'Доска' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board`);

  await expect(page.getByRole('heading', { name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Запустить онбординг')).toBeVisible();
  await expect(page.getByText('Осталось 6 дн.')).toBeVisible();

  const column = (name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
  const todo = column('To Do');
  const inProgress = column('In Progress');
  const review = column('Review');
  const done = column('Done');

  await expect(todo.getByRole('button')).toHaveCount(3);
  const card1 = cardIn(todo, 'TKT-1');
  await expect(card1).toContainText('Форма входа');
  await expect(card1.getByRole('img', { name: 'Приоритет: Высокий' })).toBeVisible();
  await expect(card1.getByLabel('Оценка: 5')).toBeVisible();
  await expect(card1.getByRole('img', { name: 'Анна' })).toBeVisible();
  await expect(card1.getByText('frontend', { exact: true })).toBeVisible();
  const card2 = cardIn(todo, 'TKT-2');
  await expect(card2.getByText('Заблокировано')).toBeVisible();
  await expect(card2.getByLabel(/^Оценка/)).toHaveCount(0);
  await expect(cardIn(todo, 'TKT-3')).toBeVisible();

  // Drag to In Progress.
  const moved = (status: string) =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        response.url().includes('/issues/TKT-1/board-status') &&
        response.request().postData()?.includes(status) === true,
    );
  let response = moved('in_progress');
  await dragCard(page, card1, inProgress);
  expect((await response).status()).toBe(204);
  await expect(cardIn(inProgress, 'TKT-1')).toBeVisible();
  await expect(todo.getByRole('button')).toHaveCount(2);

  // Shift+ArrowRight to Review.
  response = moved('review');
  await cardIn(inProgress, 'TKT-1').focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect((await response).status()).toBe(204);
  await expect(cardIn(review, 'TKT-1')).toBeVisible();
  await expect(cardIn(review, 'TKT-1')).toBeFocused();

  // Drag to Done.
  response = moved('done');
  await dragCard(page, cardIn(review, 'TKT-1'), done);
  expect((await response).status()).toBe(204);
  await expect(cardIn(done, 'TKT-1')).toBeVisible();

  await page.reload();
  await expect(cardIn(done, 'TKT-1')).toBeVisible();
  await expect(todo.getByRole('button')).toHaveCount(2);
  await expect(inProgress.getByRole('button')).toHaveCount(0);
  await expect(review.getByRole('button')).toHaveCount(0);

  // A click opens the card over the board, and the history has the last move.
  await cardIn(done, 'TKT-1').click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board/issues/TKT-1`);
  const panel = page.getByRole('dialog');
  await expect(panel.getByRole('heading', { name: 'Форма входа' })).toBeVisible();
  await panel.getByRole('tab', { name: 'История' }).click();
  await expect(panel.getByText('Статус: Review → Done')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board`);
  await expect(cardIn(done, 'TKT-1')).toBeFocused();
});

test('board of a project with only a planned sprint is empty and links to the backlog', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const web = await createProject(anna, acme, { name: 'Web', key: 'WEB' });
  const issue = await createIssue(anna, acme, web, { type: 'task', title: 'Первая' });
  const sprintId = await createSprint(anna, acme, web, 'Спринт 1', SPRINT_1_DATES);
  await moveIssue(anna, acme, web, issue.id, sprintId);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/WEB/board`);

  await expect(page.getByText('Нет активного спринта')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'To Do' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /WEB-1/ })).toHaveCount(0);

  await page.getByRole('link', { name: 'Спланировать' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/backlog`);
});
