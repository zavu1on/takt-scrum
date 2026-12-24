import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import {
  cardIn,
  createSprint,
  dragCard,
  moveIssue,
  projectUrl,
  startSprint,
} from '../support/sprint-board';

const APP_ORIGIN = 'http://localhost:3000';

const SPRINT_1_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

/** Puts the issues into «Спринт 1» in the given order and starts it. */
async function startSprintWith(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issues: Array<{ id: string }>,
) {
  const sprintId = await createSprint(account, organization, project, 'Спринт 1', SPRINT_1_DATES);
  let afterIssueId: string | null = null;
  for (const issue of issues) {
    await moveIssue(account, organization, project, issue.id, sprintId, afterIssueId);
    afterIssueId = issue.id;
  }
  await startSprint(account, organization, project, sprintId, { goal: 'Цель', ...SPRINT_1_DATES });
}

/** The user ids of the project members by their names. */
async function memberIds(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
) {
  const response = await account.api.get(`${projectUrl(organization, project)}/members`);
  const members = (await response.json()) as Array<{ userId: string; name: string }>;
  return new Map(members.map((member) => [member.name, member.userId]));
}

/** All cards of the board, column by column. */
const boardCards = (page: Page) => page.getByRole('region').getByRole('button', { name: /TKT-/ });

const assignee = (page: Page, name: string) =>
  page.getByRole('toolbar', { name: 'Исполнитель' }).getByRole('button', { name, exact: true });

const columnHeading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 3, name, exact: true });

/** Opens the list of a filter, chooses one value and closes the list. */
async function choose(page: Page, filter: 'Тип' | 'Эпик' | 'Метка', value: string) {
  await page.getByRole('button', { name: filter, exact: true }).click();
  await page.getByRole('option', { name: value }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
}

test('lead narrows the board by assignee, epic, type and «Только мои», keeps it over a reload and resets it', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  inviteMembers,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  for (const [name, role] of [
    ['Вера', 'member'],
    ['Борис', 'viewer'],
  ] as const) {
    const account = await createAccount(name);
    await verifyEmail(account);
    await joinOrganization(account, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, account),
      role,
    });
  }
  const ids = await memberIds(anna, acme, takt);

  const epic = await createIssue(anna, acme, takt, { type: 'epic', title: 'Онбординг' });
  const bug = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  const story = await createIssue(anna, acme, takt, { type: 'story', title: 'Форма входа' });
  const task = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const reviewed = await createIssue(anna, acme, takt, { type: 'story', title: 'Экспорт' });
  for (const name of ['backend', 'api']) {
    const label = await anna.api.post(`${projectUrl(acme, takt)}/labels`, {
      headers: { Origin: APP_ORIGIN },
      data: { name },
    });
    expect(label.status(), 'label was not created').toBe(201);
  }
  await updateIssue(anna, acme, takt, bug.key, { assigneeId: ids.get('Анна')!, epicId: epic.id });
  await updateIssue(anna, acme, takt, story.key, { assigneeId: ids.get('Вера')! });
  await startSprintWith(anna, acme, takt, [bug, story, task, reviewed]);
  await updateIssue(anna, acme, takt, reviewed.key, { status: 'review' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  const cards = boardCards(page);
  const reset = page.getByRole('button', { name: 'Сбросить фильтры' });
  const onlyMine = page.getByRole('button', { name: 'Только мои' });
  const allCards = [/TKT-2/, /TKT-3/, /TKT-4/, /TKT-5/];
  await expect(cards).toHaveText(allCards);

  // The values the filters offer.
  const assignees = page.getByRole('toolbar', { name: 'Исполнитель' }).getByRole('button');
  await expect(assignees).toHaveCount(3);
  for (const name of ['Без исполнителя', 'Анна', 'Вера']) {
    await expect(assignee(page, name)).toBeVisible();
  }
  await expect(assignee(page, 'Борис')).toHaveCount(0);
  await page.getByRole('button', { name: 'Эпик', exact: true }).click();
  await expect(page.getByRole('option')).toHaveText(['Без эпика', 'TKT-1 Онбординг']);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
  await page.getByRole('button', { name: 'Метка', exact: true }).click();
  await expect(page.getByRole('option')).toHaveCount(2);
  await expect(page.getByRole('option', { name: 'backend' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'api' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(reset).toBeHidden();

  // Two assignees: a member and «Без исполнителя».
  await assignee(page, 'Вера').click();
  await assignee(page, 'Без исполнителя').click();
  await expect(cards).toHaveText([/TKT-3/, /TKT-4/, /TKT-5/]);
  await reset.click();
  await expect(cards).toHaveText(allCards);

  // The cards of an epic.
  await choose(page, 'Эпик', 'TKT-1 Онбординг');
  await expect(cards).toHaveText([/TKT-2/]);
  await reset.click();
  await expect(cards).toHaveText(allCards);

  // «Только мои» replaces the chosen assignee.
  await assignee(page, 'Вера').click();
  await expect(cards).toHaveText([/TKT-3/]);
  await onlyMine.click();
  await expect(cards).toHaveText([/TKT-2/]);
  await expect(assignee(page, 'Анна')).toHaveAttribute('aria-pressed', 'true');
  await expect(assignee(page, 'Вера')).toHaveAttribute('aria-pressed', 'false');

  // The reset removes every filter.
  await choose(page, 'Тип', 'Bug');
  await reset.click();
  await expect(cards).toHaveText(allCards);
  await expect(onlyMine).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: 'Тип', exact: true })).toBeVisible();
  await expect(reset).toBeHidden();

  // The column counters while a part of the cards is hidden.
  await choose(page, 'Тип', 'Bug');
  for (const name of ['To Do 1 из 3', 'In Progress 0 из 0', 'Review 0 из 1', 'Done 0 из 0']) {
    await expect(columnHeading(page, name)).toBeVisible();
  }
  await reset.click();
  await expect(columnHeading(page, 'To Do 3')).toBeVisible();

  // The filters survive a reload.
  await onlyMine.click();
  await choose(page, 'Тип', 'Bug');
  await expect(cards).toHaveText([/TKT-2/]);
  await page.reload();
  await expect(onlyMine).toHaveAttribute('aria-pressed', 'true');
  await expect(cards).toHaveText([/TKT-2/]);
  await expect(columnHeading(page, 'To Do 1 из 3')).toBeVisible();
  await page.getByRole('button', { name: 'Тип · 1' }).click();
  await expect(page.getByRole('option', { name: 'Bug' })).toHaveAttribute('data-checked', 'true');
});

test('lead sees only the cards that match both the type and the assignee', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  inviteMembers,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
  });
  const ids = await memberIds(anna, acme, takt);

  // The epic takes TKT-1, so the keys are the ones of the scenario.
  await createIssue(anna, acme, takt, { type: 'epic', title: 'Онбординг' });
  const veraBug = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  const veraStory = await createIssue(anna, acme, takt, { type: 'story', title: 'Форма входа' });
  const annaBug = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает экспорт' });
  await updateIssue(anna, acme, takt, veraBug.key, { assigneeId: ids.get('Вера')! });
  await updateIssue(anna, acme, takt, veraStory.key, { assigneeId: ids.get('Вера')! });
  await updateIssue(anna, acme, takt, annaBug.key, { assigneeId: ids.get('Анна')! });
  await startSprintWith(anna, acme, takt, [veraBug, veraStory, annaBug]);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  const cards = boardCards(page);
  await expect(cards).toHaveText([/TKT-2/, /TKT-3/, /TKT-4/]);

  await choose(page, 'Тип', 'Bug');
  await assignee(page, 'Вера').click();
  await expect(cards).toHaveText([/TKT-2/]);
});

test('lead moves cards while others are hidden, opens one over the filtered board and reassigns it away', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  inviteMembers,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
  });
  const ids = await memberIds(anna, acme, takt);

  // The epic takes TKT-1, so the keys are the ones of the scenarios.
  await createIssue(anna, acme, takt, { type: 'epic', title: 'Онбординг' });
  const bug = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  const todoStory = await createIssue(anna, acme, takt, { type: 'story', title: 'Форма входа' });
  const movedStory = await createIssue(anna, acme, takt, { type: 'story', title: 'Экспорт' });
  await updateIssue(anna, acme, takt, bug.key, { assigneeId: ids.get('Анна')! });
  await startSprintWith(anna, acme, takt, [bug, todoStory, movedStory]);
  await updateIssue(anna, acme, takt, movedStory.key, { status: 'in_progress' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  const column = (name: string) =>
    page.getByRole('region', { name: new RegExp(`^${name}`), includeHidden: true });
  const todo = column('To Do');
  const inProgress = column('In Progress');
  const review = column('Review');
  const cards = (where: ReturnType<typeof column>) => where.getByRole('button', { name: /TKT-/ });
  const reset = page.getByRole('button', { name: 'Сбросить фильтры' });
  const moved = (status: string) =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        response.url().includes('/issues/TKT-2/board-status') &&
        response.request().postData()?.includes(status) === true,
    );
  await expect(cards(todo)).toHaveText([/TKT-2/, /TKT-3/]);
  await expect(cards(inProgress)).toHaveText([/TKT-4/]);

  // Drag while TKT-3 and TKT-4 are hidden.
  await choose(page, 'Тип', 'Bug');
  await expect(columnHeading(page, 'To Do 1 из 2')).toBeVisible();
  let response = moved('in_progress');
  await dragCard(page, cardIn(todo, 'TKT-2'), inProgress);
  expect((await response).status()).toBe(204);
  await expect(cardIn(inProgress, 'TKT-2')).toBeVisible();
  await expect(columnHeading(page, 'To Do 0 из 1')).toBeVisible();
  await expect(columnHeading(page, 'In Progress 1 из 2')).toBeVisible();

  // The hidden issues kept their columns, and the sprint order places the moved card.
  await reset.click();
  await expect(cards(todo)).toHaveText([/TKT-3/]);
  await expect(cards(inProgress)).toHaveText([/TKT-2/, /TKT-4/]);
  await page.reload();
  await expect(cards(todo)).toHaveText([/TKT-3/]);
  await expect(cards(inProgress)).toHaveText([/TKT-2/, /TKT-4/]);

  // Shift+ArrowRight while the other cards are hidden.
  await choose(page, 'Тип', 'Bug');
  await expect(cards(inProgress)).toHaveText([/TKT-2/]);
  response = moved('review');
  await cardIn(inProgress, 'TKT-2').focus();
  await page.keyboard.press('Shift+ArrowRight');
  expect((await response).status()).toBe(204);
  await expect(cardIn(review, 'TKT-2')).toBeFocused();
  await expect(page.getByText('TKT-2 перемещена в Review')).toBeAttached();

  // The panel of a card keeps the filter.
  await cardIn(review, 'TKT-2').click();
  const panel = page.getByRole('dialog', { name: 'Bug TKT-2' });
  await expect(panel.getByRole('heading', { name: 'Падает вход' })).toBeVisible();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board/issues/TKT-2?type=bug`);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board?type=bug`);
  await expect(page.getByRole('button', { name: 'Тип · 1' })).toBeVisible();
  await expect(boardCards(page)).toHaveText([/TKT-2/]);
  await expect(cardIn(review, 'TKT-2')).toBeFocused();

  // Back to To Do with Shift+ArrowLeft, next to the hidden TKT-3.
  response = moved('in_progress');
  await page.keyboard.press('Shift+ArrowLeft');
  expect((await response).status()).toBe(204);
  await expect(cardIn(inProgress, 'TKT-2')).toBeFocused();
  response = moved('todo');
  await page.keyboard.press('Shift+ArrowLeft');
  expect((await response).status()).toBe(204);
  await expect(cardIn(todo, 'TKT-2')).toBeFocused();

  // A card that no longer matches after a change in the panel leaves the board.
  await reset.click();
  await page.getByRole('button', { name: 'Только мои' }).click();
  await expect(cards(todo)).toHaveText([/TKT-2/]);
  await expect(columnHeading(page, 'To Do 1 из 2')).toBeVisible();
  await cardIn(todo, 'TKT-2').click();
  await panel.getByRole('combobox', { name: 'Исполнитель: Анна' }).click();
  const saved = page.waitForResponse(
    (result) => result.request().method() === 'PATCH' && result.url().endsWith('/issues/TKT-2'),
  );
  await page.getByRole('option', { name: 'Вера' }).click();
  expect((await saved).status()).toBe(200);
  await expect(panel.getByRole('combobox', { name: 'Исполнитель: Вера' })).toBeVisible();
  // The open panel hides the board from the accessibility tree.
  await expect(cardIn(todo, 'TKT-2')).toHaveCount(0);
  await expect(
    page.getByRole('heading', {
      level: 3,
      name: 'To Do 0 из 2',
      exact: true,
      includeHidden: true,
    }),
  ).toBeVisible();
  await expect(panel).toBeVisible();
});

test('viewer filters the board by type and has no «Только мои»', async ({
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
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  // The epic takes TKT-1, so the keys are the ones of the scenario.
  await createIssue(anna, acme, takt, { type: 'epic', title: 'Онбординг' });
  const bug = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  const story = await createIssue(anna, acme, takt, { type: 'story', title: 'Форма входа' });
  await startSprintWith(anna, acme, takt, [bug, story]);
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  const cards = boardCards(page);
  await expect(cards).toHaveText([/TKT-2/, /TKT-3/]);
  // Anna's avatar shows that the project members are loaded, so the toggle would be there too.
  await expect(assignee(page, 'Анна')).toBeVisible();
  await expect(assignee(page, 'Без исполнителя')).toBeVisible();
  for (const name of ['Тип', 'Эпик', 'Метка']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'Только мои' })).toHaveCount(0);

  await choose(page, 'Тип', 'Bug');
  await expect(cards).toHaveText([/TKT-2/]);
});
