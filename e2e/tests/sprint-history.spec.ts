import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type IssueChanges,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { tabTo } from '../support/keyboard';
import { joinOrganization } from '../support/organization-members';
import { completeSprint, createSprint, moveIssue, startSprint } from '../support/sprint-board';

test.use({ now: '2027-01-10T21:30:00Z' });

const projectTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name, exact: true });

const reportTabs = (page: Page) => page.getByRole('navigation', { name: 'Виды отчётов' });

const reportTab = (page: Page, name: string) =>
  reportTabs(page).getByRole('link', { name, exact: true });

/** The history is the third view of the reports, under their heading and tabs. */
async function expectHistoryView(page: Page) {
  await expect(page.getByRole('heading', { level: 2, name: 'Отчёты' })).toBeVisible();
  await expect(reportTabs(page).getByRole('link')).toHaveText(['Burndown', 'Velocity', 'Спринты']);
  await expect(reportTab(page, 'Спринты')).toHaveAttribute('aria-current', 'page');
  await expect(projectTab(page, 'Отчёты')).toHaveAttribute('aria-current', 'page');
  await expect(projectTab(page, 'Спринт')).not.toHaveAttribute('aria-current', 'page');
}

const historyLink = (page: Page) =>
  page.getByRole('link', { name: 'История спринтов', exact: true });

const historyRows = (page: Page) =>
  page.getByRole('list', { name: 'История спринтов' }).getByRole('listitem');

const historyRow = (page: Page, sprintName: string) =>
  historyRows(page).filter({ has: page.getByRole('link', { name: sprintName, exact: true }) });

interface IssueFactories {
  createIssue: (
    account: Account,
    organization: OrganizationSummary,
    project: ProjectSummary,
    issue: { type: 'task'; title: string; storyPoints: number },
  ) => Promise<{ id: string; key: string }>;
  updateIssue: (
    account: Account,
    organization: OrganizationSummary,
    project: ProjectSummary,
    issueRef: string,
    changes: IssueChanges,
  ) => Promise<void>;
}

/** Completes «Спринт 1» with 8 committed points, 5 of them done. */
async function completeFirstSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  { createIssue, updateIssue }: IssueFactories,
) {
  const done = await createIssue(account, organization, project, {
    type: 'task',
    title: 'Первая',
    storyPoints: 5,
  });
  const open = await createIssue(account, organization, project, {
    type: 'task',
    title: 'Вторая',
    storyPoints: 3,
  });
  const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
  const sprintId = await createSprint(account, organization, project, 'Спринт 1', dates);
  await moveIssue(account, organization, project, done.id, sprintId);
  await moveIssue(account, organization, project, open.id, sprintId, done.id);
  await startSprint(account, organization, project, sprintId, {
    goal: 'Запустить онбординг',
    ...dates,
  });
  await updateIssue(account, organization, project, done.key, { status: 'done' });
  await completeSprint(account, organization, project, sprintId);
}

async function expectFirstSprintSummary(page: Page) {
  const row = historyRow(page, 'Спринт 1');
  await expect(row.getByText('4–17 янв. 2027 г.', { exact: true })).toBeVisible();
  await expect(row.getByText('Запустить онбординг', { exact: true })).toBeVisible();
  await expect(
    row.getByText('Коммит: 8 SP · Выполнено: 5 SP · 63%', { exact: true }),
  ).toBeVisible();
  await expect(row.getByText('Пульс: 100 из 100 · Ровный ритм', { exact: true })).toBeVisible();
}

test('the sprint history tab tells why it is empty before the first sprint and while it runs', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Первая' });
  const dates = { startDate: '2027-01-11', endDate: '2027-01-24' };
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
  await moveIssue(anna, acme, takt, issue.id, sprintId);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await projectTab(page, 'Спринт').click();
  await expect(page.getByText('Нет активного спринта')).toBeVisible();

  await historyLink(page).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints`);
  await expectHistoryView(page);
  await expect(page.getByText('Отчёты появятся после первого спринта')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'История спринтов' })).toHaveCount(0);
  await expect(page.getByRole('list', { name: 'История спринтов' })).toHaveCount(0);
  await expect(projectTab(page, 'Спринт')).toHaveAttribute(
    'href',
    `/o/${acme.slug}/p/TKT/sprints/active`,
  );
  await expect(projectTab(page, 'Отчёты')).toHaveAttribute('href', `/o/${acme.slug}/p/TKT/reports`);

  await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить онбординг', ...dates });
  await page.reload();
  await expectHistoryView(page);
  await expect(page.getByRole('heading', { level: 3, name: 'История спринтов' })).toBeVisible();
  await expect(page.getByText('Завершённых спринтов пока нет')).toBeVisible();
  await expect(page.getByText('Спринт появится здесь после завершения')).toBeVisible();
  await expect(page.getByText('Отчёты появятся после первого спринта')).toHaveCount(0);
});

test('a completed sprint joins the history and opens by its name', async ({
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
  await completeFirstSprint(anna, acme, takt, { createIssue, updateIssue });
  const next = await createIssue(anna, acme, takt, { type: 'task', title: 'Третья' });
  const dates = { startDate: '2027-01-11', endDate: '2027-01-24' };
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 2', dates);
  await moveIssue(anna, acme, takt, next.id, sprintId);
  await startSprint(anna, acme, takt, sprintId, { goal: 'Собрать отзывы', ...dates });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/reports`);
  await reportTab(page, 'Спринты').click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints`);
  await expectHistoryView(page);
  await expect(reportTab(page, 'Burndown')).toHaveAttribute(
    'href',
    `/o/${acme.slug}/p/TKT/reports`,
  );
  await expect(reportTab(page, 'Velocity')).toHaveAttribute(
    'href',
    `/o/${acme.slug}/p/TKT/reports/velocity`,
  );
  await expect(page.getByRole('heading', { level: 3, name: 'История спринтов' })).toBeVisible();
  await expect(historyRows(page).getByRole('link')).toHaveText(['Спринт 1']);
  await expectFirstSprintSummary(page);

  // No reload from here: the history that was already open has to see the next completion.
  await projectTab(page, 'Спринт').click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/2`);
  await page.getByRole('button', { name: 'Завершить спринт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Завершить «Спринт 2»' });
  await dialog.getByRole('button', { name: 'Завершить спринт' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Завершён', { exact: true })).toBeVisible();

  await historyLink(page).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints`);
  await expect(historyRows(page).getByRole('link')).toHaveText(['Спринт 2', 'Спринт 1']);

  await historyRow(page, 'Спринт 1').getByRole('link', { name: 'Спринт 1', exact: true }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Завершён', { exact: true })).toBeVisible();
  await expect(page.getByText('Коммит: 8 SP · Выполнено: 5 SP', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Завершить спринт' })).toHaveCount(0);
});

test('the sprint history opens a sprint from the keyboard and lets the mouse select its goal', async ({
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
  await completeFirstSprint(anna, acme, takt, { createIssue, updateIssue });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints`);
  const goal = historyRow(page, 'Спринт 1').getByText('Запустить онбординг', { exact: true });
  await expect(goal).toBeVisible();
  const box = await goal.boundingBox();
  await page.mouse.move(box!.x + 1, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width - 1, box!.y + box!.height / 2, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.toString().trim()))
    .toBe('Запустить онбординг');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints`);

  // Reload, so that the focus starts at the top of the page again.
  await page.reload();
  await tabTo(page, page.getByRole('link', { name: 'Спринт 1', exact: true }));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
});

test('a member outside the project reads the history as a viewer', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  createIssue,
  updateIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await completeFirstSprint(anna, acme, takt, { createIssue, updateIssue });
  // A member of the organization outside the project is a Viewer of it.
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints`);
  await expectHistoryView(page);
  await expect(historyRows(page).getByRole('link')).toHaveText(['Спринт 1']);
  await expectFirstSprintSummary(page);
});
