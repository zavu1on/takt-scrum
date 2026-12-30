import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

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

test('lead changes the scope of the active sprint and sees it in the section and the history', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Третья', storyPoints: 3 });
  const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
  const sprint1Id = await createSprint(anna, acme, takt, 'Спринт 1', dates);
  await createSprint(anna, acme, takt, 'Спринт 2', {
    startDate: '2027-01-18',
    endDate: '2027-01-31',
  });
  await moveIssue(anna, acme, takt, issue1.id, sprint1Id);
  await moveIssue(anna, acme, takt, issue2.id, sprint1Id, issue1.id);
  const started = await anna.api.post(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/sprints/${sprint1Id}/start`,
    { headers: { Origin: APP_ORIGIN }, data: { goal: 'Запустить онбординг', ...dates } },
  );
  expect(started.status(), 'sprint was not started').toBe(200);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const sprint = page.getByRole('region', { name: /^Спринт 1 / });
  const sprintRows = page.getByRole('list', { name: 'Спринт 1' }).getByRole('listitem');
  const isPut = (response: { request(): { method(): string }; url(): string }) =>
    response.request().method() === 'PUT' && response.url().includes('/backlog-position');

  await expect(sprint.getByText('Коммит: 8 SP · Сейчас: 8 SP')).toBeVisible();

  // Drag TKT-3 from the backlog into the active sprint.
  const dropped = page.waitForResponse(isPut);
  await dragHandleInto(page, 'Переместить TKT-3', sprintRows.filter({ hasText: 'TKT-2' }));
  expect((await dropped).status()).toBe(204);
  await expect(sprintRows).toHaveCount(3);
  await expect(sprint.getByText('Коммит: 8 SP · Сейчас: 11 SP (+3)')).toBeVisible();

  // Move TKT-1 back to the backlog with the row menu.
  await page.getByRole('button', { name: 'Действия с задачей TKT-1' }).click();
  const returned = page.waitForResponse(isPut);
  await page.getByRole('menuitem', { name: 'Переместить в бэклог' }).click();
  await expect(sprintRows).toHaveCount(2);
  await expect(sprint.getByText('Коммит: 8 SP · Сейчас: 6 SP (\u22122)')).toBeVisible();
  expect((await returned).status()).toBe(204);

  await page.reload();
  await expect(sprint.getByText('Коммит: 8 SP · Сейчас: 6 SP (\u22122)')).toBeVisible();

  // The history of both issues has the scope entries.
  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-3`);
  const card = page.getByRole('dialog');
  await card.getByRole('tab', { name: 'История' }).click();
  await expect(card.getByText('Добавлена в «Спринт 1»')).toBeVisible();

  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-1`);
  await card.getByRole('tab', { name: 'История' }).click();
  await expect(card.getByText('Убрана из «Спринт 1»')).toBeVisible();

  // Raising the estimate of TKT-2 from 3 to 5 brings the current scope back to the commit.
  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-2`);
  await card.getByRole('combobox', { name: 'Оценка: 3' }).click();
  await page.getByRole('option', { name: '5', exact: true }).click();
  await expect(card.getByRole('combobox', { name: 'Оценка: 5' })).toBeVisible();
  await expect(sprint.getByText('Коммит: 8 SP · Сейчас: 8 SP')).toBeVisible();
  await expect(sprint.getByText('Сейчас: 8 SP (')).toHaveCount(0);
});
