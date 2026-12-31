import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization } from '../support/organization-members';
import { expectOnTop } from '../support/on-top';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const APP_ORIGIN = 'http://localhost:3000';
const SPRINT_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

// A hotkey works only after the component that owns it is mounted, so every test waits for a
// visible part of the loaded page before the first key.

const card = (page: Page) => page.getByRole('dialog', { name: /TKT-1/ });
const cheatSheet = (page: Page) => page.getByRole('dialog', { name: 'Горячие клавиши' });
const projectDialog = (page: Page) => page.getByRole('dialog', { name: 'Выберите проект' });
const newIssueField = (page: Page) => page.getByLabel('Новая задача');
const searchField = (page: Page) => page.getByRole('combobox', { name: 'Поиск задач' });
const backlogRows = (page: Page) =>
  page.getByRole('list', { name: 'Бэклог', exact: true }).getByRole('listitem');
// The drag handle and the menu button of a card name the key too, but only the card shows it.
const boardCard = (page: Page) => page.getByRole('button').filter({ hasText: 'TKT-1' });

async function pressKeys(page: Page, ...keys: string[]) {
  for (const key of keys) await page.keyboard.press(key);
}

/** Puts the issue into a new sprint and starts it. It is the first sprint, so its number is 1. */
async function startFirstSprint(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issueId: string,
) {
  const sprintId = await createSprint(account, organization, project, 'Спринт 1', SPRINT_DATES);
  await moveIssue(account, organization, project, issueId, sprintId);
  await startSprint(account, organization, project, sprintId, {
    goal: 'Запустить вход',
    ...SPRINT_DATES,
  });
}

async function visitProject(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
) {
  const response = await account.api.put(`${projectUrl(organization, project)}/visit`, {
    headers: { Origin: APP_ORIGIN },
  });
  expect(response.ok(), 'project visit was not recorded').toBe(true);
}

test('Переход на доску, N на доске, Перезагрузка после N', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await startFirstSprint(anna, acme, takt, issue.id);
  await createIssue(anna, acme, takt, { type: 'task', title: 'Из бэклога' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(backlogRows(page).filter({ hasText: 'TKT-2' })).toBeVisible();
  await pressKeys(page, 'g', 'd');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board`);
  await expect(boardCard(page)).toBeVisible();

  await page.keyboard.press('n');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(newIssueField(page)).toBeFocused();
  await expect(newIssueField(page)).toHaveValue('');

  await page.reload();
  await expect(backlogRows(page).filter({ hasText: 'TKT-2' })).toBeVisible();
  await expect(newIssueField(page)).toBeHidden();
});

test('Переход к активному спринту', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await startFirstSprint(anna, acme, takt, issue.id);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(boardCard(page)).toBeVisible();
  await pressKeys(page, 'g', 's');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
});

test('Переход в отчёты и бэклог у Viewer', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await startFirstSprint(anna, acme, takt, issue.id);
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(boardCard(page)).toBeVisible();
  await pressKeys(page, 'g', 'r');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/reports`);
  await expect(page.getByRole('link', { name: 'Отчёты' })).toBeVisible();
  await pressKeys(page, 'g', 'b');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
});

test('S без G в карточке открывает «Статус», а S после G в карточке ведёт в спринт', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await startFirstSprint(anna, acme, takt, issue.id);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const status = card(page).getByRole('combobox', { name: /^Статус:/ });
  await expect(status).toBeVisible();

  await page.keyboard.press('s');
  await expect(page.getByRole('option', { name: 'In Progress' })).toBeVisible();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(status).toBeFocused();

  await pressKeys(page, 'g', 's');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(page.getByRole('heading', { name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByRole('listbox')).toBeHidden();
});

test('N при открытой карточке закрывает её и сохраняет фильтр бэклога', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(backlogRows(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Тип', exact: true }).click();
  await page.getByRole('option', { name: 'Bug' }).click();
  await page.keyboard.press('Escape');
  await expect(backlogRows(page)).toHaveCount(1);
  await backlogRows(page).first().click();
  await expect(card(page).getByRole('heading', { name: 'Падает вход' })).toBeVisible();
  const { search } = new URL(page.url());
  expect(search).not.toBe('');

  await page.keyboard.press('n');
  await expect(card(page)).toBeHidden();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog${search}`);
  await expect(page.getByRole('button', { name: 'Тип · 1' })).toBeVisible();
  await expect(backlogRows(page)).toHaveCount(1);
  await expect(newIssueField(page)).toBeFocused();
});

test('Новая задача с главной: N и Enter ведут в последний открытый проект', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const web = await createProject(anna, acme, { name: 'Сайт', key: 'WEB' });
  await visitProject(anna, acme, web);
  await visitProject(anna, acme, takt);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await page.keyboard.press('n');
  await expect(projectDialog(page).getByRole('option', { name: /TKT/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(newIssueField(page)).toBeFocused();
});

test('Переход с поиском проекта', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createProject(anna, acme, { name: 'Сайт', key: 'WEB' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/projects`);
  await expect(page.getByRole('tabpanel').getByRole('link', { name: /WEB/ })).toBeVisible();
  await pressKeys(page, 'g', 'd');
  const dialog = projectDialog(page);
  await expect(dialog.getByRole('option')).toHaveCount(2);
  await page.keyboard.type('сай');
  await expect(dialog.getByRole('option')).toHaveCount(1);
  await expect(dialog.getByRole('option', { name: /WEB.*Сайт/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/board`);
});

test('Viewer выбирает проект и не получает поле новой задачи', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await page.keyboard.press('n');
  await projectDialog(page).getByRole('option', { name: /TKT/ }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(backlogRows(page)).toHaveCount(1);
  await expect(page.getByText('В этом проекте вы не можете создавать задачи')).toBeVisible();
  await expect(newIssueField(page)).toBeHidden();
});

test('Фокус в поиске на доске и Поиск при открытой карточке', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  await startFirstSprint(anna, acme, takt, issue.id);

  const page = await anna.openPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(boardCard(page)).toBeVisible();
  await page.keyboard.press('/');
  await expect(searchField(page)).toBeFocused();
  await expect(searchField(page)).toHaveValue('');
  await page.keyboard.press('Escape');
  await searchField(page).blur();

  await boardCard(page).click();
  await expect(card(page).getByRole('heading', { name: 'Падает вход' })).toBeFocused();
  await page.keyboard.press('/');
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.type('вход');
  await expect(searchField(page)).toHaveValue('вход');
  const result = page.getByRole('option', { name: /TKT-1 Падает вход/ });
  await expect(result).toBeVisible();
  await expectOnTop(searchField(page));
  await expectOnTop(result);
});

test('Esc в поиске при открытой карточке возвращает фокус в карточку и не закрывает её', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });

  const page = await anna.openPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const title = card(page).getByRole('heading', { name: 'Падает вход' });
  await expect(title).toBeFocused();

  await page.keyboard.press('/');
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(title).toBeFocused();
  await expect(searchField(page)).not.toBeFocused();
  await expect(card(page)).toBeVisible();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);

  await page.keyboard.press('/');
  await expect(searchField(page)).toBeFocused();
  await page.keyboard.type('вход');
  const result = page.getByRole('option', { name: /TKT-1 Падает вход/ });
  await expect(result).toBeVisible();

  // The first `Esc` only hides the list of results.
  await page.keyboard.press('Escape');
  await expect(result).toBeHidden();
  await expect(searchField(page)).toHaveValue('вход');
  await expect(searchField(page)).toBeFocused();
  await expect(card(page)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(title).toBeFocused();
  await expect(card(page)).toBeVisible();
  await expect(searchField(page)).toHaveValue('вход');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);

  await page.keyboard.press('Escape');
  await expect(card(page)).toBeHidden();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
});

test('Узкий экран: «/» раскрывает поиск в шапке', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await createProject(anna, acme, { name: 'Takt', key: 'TKT' });

  const page = await anna.openPage();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/o/${acme.slug}/projects`);
  await expect(page.getByRole('tabpanel').getByRole('link', { name: /TKT/ })).toBeVisible();
  await expect(searchField(page)).toBeHidden();
  await page.keyboard.press('/');

  await expect(
    page.getByRole('banner').getByRole('combobox', { name: 'Поиск задач' }),
  ).toBeFocused();
  await expect(searchField(page)).toHaveValue('');
});

test('Смена организации с клавиатуры', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await page.keyboard.press('o');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect
    .poll(() => menu.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true);
  await expect(async () => {
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem', { name: 'Beta' })).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/o/${beta.slug}`);
  await expect(page.getByRole('button', { name: 'Beta' })).toBeVisible();
});

test('Узкое окно: «O» открывает сайдбар и меню переключателя', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await createOrganization(anna, 'Beta');

  const page = await anna.openPage();
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await page.keyboard.press('o');

  const menu = page.getByRole('menu');
  const acmeItem = menu.getByRole('menuitem', { name: 'Acme' });
  const betaItem = menu.getByRole('menuitem', { name: 'Beta' });
  await expect(acmeItem).toBeInViewport({ ratio: 1 });
  await expect(betaItem).toBeInViewport({ ratio: 1 });
  // The open menu hides the sidebar below it from screen readers.
  await expect(page.getByRole('dialog', { includeHidden: true })).toBeVisible();
  await expectOnTop(acmeItem);
  await expectOnTop(betaItem);
  await expect
    .poll(() => menu.evaluate((element) => element.contains(document.activeElement)))
    .toBe(true);
  // The focus stays in the menu: the arrows move inside it.
  await page.keyboard.press('ArrowDown');
  await expect(menu.locator('[role="menuitem"]:focus')).toBeVisible();
});

test('Открытие клавишей: шпаргалка называет все клавиши', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await page.keyboard.press('?');

  const sheet = cheatSheet(page);
  await expect(
    sheet.getByRole('list', { name: 'Любая страница организации' }).getByRole('listitem'),
  ).toHaveText([
    /^Командная палитра\s*Ctrl\s*K$/,
    /^Новая задача\s*N$/,
    /^Поиск задач\s*\/$/,
    /^Переключатель организаций\s*O$/,
    /^Бэклог проекта\s*G\s*затем\s*B$/,
    /^Доска проекта\s*G\s*затем\s*D$/,
    /^Активный спринт\s*G\s*затем\s*S$/,
    /^Отчёты проекта\s*G\s*затем\s*R$/,
    /^Горячие клавиши\s*\?$/,
  ]);
  await expect(
    sheet.getByRole('list', { name: 'Карточка задачи' }).getByRole('listitem'),
  ).toHaveText([
    /^Скопировать ключ задачи\s*C$/,
    /^Исполнитель\s*A$/,
    /^Статус\s*S$/,
    /^Приоритет\s*P$/,
    /^Оценка\s*E$/,
    /^Метки\s*L$/,
  ]);
});

test('Открытая карточка: «?» открывает шпаргалку, а Esc оставляет карточку', async ({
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
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await startFirstSprint(anna, acme, takt, issue.id);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await boardCard(page).click();
  await expect(card(page).getByRole('heading', { name: 'Настроить CI' })).toBeVisible();

  await page.keyboard.press('?');
  await expect(cheatSheet(page)).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(cheatSheet(page)).toBeHidden();
  await expect(card(page).getByRole('heading', { name: 'Настроить CI' })).toBeVisible();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board/issues/TKT-1`);
});

test('Ввод текста: символы клавиш остаются в поле поиска', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(backlogRows(page)).toHaveCount(1);
  await searchField(page).click();
  await page.keyboard.type('go?/n');

  await expect(searchField(page)).toHaveValue('go?/n');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(cheatSheet(page)).toBeHidden();
  await expect(newIssueField(page)).toBeHidden();
});

test('Отключение, Палитра с отключёнными клавишами, Выбор после перезагрузки, Включение обратно', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(backlogRows(page)).toHaveCount(1);
  const sheet = cheatSheet(page);
  const enabled = sheet.getByRole('checkbox', { name: 'Включить горячие клавиши' });

  await test.step('Отключение', async () => {
    await page.keyboard.press('?');
    await expect(enabled).toBeChecked();
    await expect(enabled).toHaveAccessibleDescription('Командная палитра (Ctrl K) работает всегда');
    await enabled.click();
    await expect(enabled).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await pressKeys(page, 'n', '?', 'g', 'd');
    await expect(newIssueField(page)).toBeHidden();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  });

  await test.step('Палитра с отключёнными клавишами', async () => {
    const palette = page.getByRole('dialog', { name: 'Командная палитра' });
    await page.keyboard.press('Control+k');
    await expect(palette.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();
  });

  await test.step('Выбор после перезагрузки', async () => {
    await page.reload();
    await expect(backlogRows(page)).toHaveCount(1);
    await page.keyboard.press('?');
    await expect(sheet).toBeHidden();
  });

  await test.step('Включение обратно', async () => {
    await page.getByRole('button', { name: 'Анна' }).click();
    await page.getByRole('menuitem', { name: 'Горячие клавиши' }).click();
    await expect(enabled).not.toBeChecked();
    await enabled.click();
    await expect(enabled).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    await page.keyboard.press('?');
    await expect(sheet).toBeVisible();
  });
});
