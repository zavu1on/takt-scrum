import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { joinOrganization } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// The palette and its keys work only after the organization is loaded, so every test waits for a
// visible part of the loaded page before the first key.

const palette = (page: Page) => page.getByRole('dialog', { name: 'Командная палитра' });
const paletteField = (page: Page) => palette(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) =>
  palette(page).getByRole('option', { name, exact: true });
const group = (page: Page, name: string) => palette(page).getByRole('group', { name, exact: true });
const projectHeading = (page: Page, name: string) =>
  page.getByRole('heading', { level: 1, name, exact: true });
const newIssueField = (page: Page) => page.getByLabel('Новая задача');

async function openPalette(page: Page) {
  await page.keyboard.press('Control+k');
  await expect(paletteField(page)).toBeFocused();
  await expect(paletteField(page)).toHaveValue('');
}

/** Types the text and runs the row with `Enter`, once that row is the chosen one. */
async function typeAndRun(page: Page, text: string, row: string | RegExp) {
  await page.keyboard.type(text);
  await expect(option(page, row)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
}

test('Открытие сочетанием и Доска с клавиатуры', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(projectHeading(page, 'TKT · Takt')).toBeVisible();
  await openPalette(page);
  await typeAndRun(page, 'дос', 'Доска');

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board`);
  await expect(palette(page)).toBeHidden();
  const main = page.getByRole('main');
  await expect(main).toBeFocused();
  await expect(main).toHaveCSS('outline-style', 'none');

  // The same page again: the address does not change, but the focus still comes back to main.
  await openPalette(page);
  await typeAndRun(page, 'дос', 'Доска');
  await expect(palette(page)).toBeHidden();
  await expect(main).toBeFocused();
});

test('Палитра из текстового поля: список поиска скрыт, а текст остаётся', async ({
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
  // A narrower header forgets the text of the search when the field loses the focus.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/o/${acme.slug}/projects`);
  // The open palette hides the header from screen readers.
  const search = page.getByRole('combobox', { name: 'Поиск задач', includeHidden: true });
  await search.click();
  await page.keyboard.type('вход');
  const result = page.getByRole('option', { name: /TKT-1 Падает вход/ });
  await expect(result).toBeVisible();

  await openPalette(page);
  await expect(result).toBeHidden();
  await expect(search).toHaveValue('вход');
});

test('Esc при открытой карточке закрывает только палитру', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog', { name: /TKT-1/ });
  const title = card.getByRole('heading', { name: 'Падает вход' });
  await expect(title).toBeFocused();
  await openPalette(page);

  await page.keyboard.press('Escape');
  await expect(palette(page)).toBeHidden();
  await expect(card).toBeVisible();
  await expect(title).toBeFocused();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
});

test('Переход к другому проекту', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(projectHeading(page, 'TKT · Takt')).toBeVisible();
  await openPalette(page);
  await typeAndRun(page, 'сай', /WEB.*Сайт/);

  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/backlog`);
});

test('Новая задача с доски', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(projectHeading(page, 'TKT · Takt')).toBeVisible();
  await openPalette(page);
  await expect(option(page, 'Новая задача')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(newIssueField(page)).toBeFocused();
});

test('Новая задача вне проекта', async ({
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
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await openPalette(page);
  await expect(option(page, 'Новая задача')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');

  const projectDialog = page.getByRole('dialog', { name: 'Выберите проект' });
  await expect(projectDialog.getByRole('option', { name: /TKT/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(newIssueField(page)).toBeFocused();
});

test('Viewer в проекте не видит «Новую задачу»', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  // The heading comes with the project, which also carries the permissions.
  await expect(projectHeading(page, 'TKT · Takt')).toBeVisible();
  await openPalette(page);

  await expect(option(page, 'Бэклог')).toBeVisible();
  await expect(option(page, 'Отчёты')).toBeVisible();
  await expect(option(page, 'Новая задача')).toHaveCount(0);
});

test('Переход в другую организацию', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');
  await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createProject(anna, beta, { name: 'Bet', key: 'BET' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await openPalette(page);
  await typeAndRun(page, 'beta', 'Beta');

  await expect(page).toHaveURL(`/o/${beta.slug}`);
  await expect(page.getByRole('heading', { name: 'Beta' })).toBeVisible();
  await openPalette(page);
  await expect(group(page, 'Проекты').getByRole('option', { name: /BET/ })).toBeVisible();
  await expect(group(page, 'Проекты').getByRole('option', { name: /TKT/ })).toHaveCount(0);
  await expect(group(page, 'Организации').getByRole('option', { name: 'Acme' })).toBeVisible();
});

test('Тёмная тема сохраняется после перезагрузки', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const response = await anna.api.patch(`${BACKEND_URL}/api/me`, {
    headers: { Origin: APP_ORIGIN },
    data: { theme: 'light' },
  });
  expect(response.ok(), 'light theme was not saved').toBe(true);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await openPalette(page);
  await expect(option(page, 'Светлая тема')).toHaveAttribute('aria-checked', 'true');

  const saved = page.waitForResponse(
    (reply) => reply.url().endsWith('/api/me') && reply.request().method() === 'PATCH',
  );
  await option(page, 'Тёмная тема').click();
  expect((await saved).ok()).toBe(true);
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await openPalette(page);
  await expect(option(page, 'Тёмная тема')).toHaveAttribute('aria-checked', 'true');
});

test('Задача по ключу из другого проекта', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const web = await createProject(anna, acme, { name: 'Сайт', key: 'WEB' });
  await createIssue(anna, acme, web, { type: 'task', title: 'Страница входа' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(projectHeading(page, 'TKT · Takt')).toBeVisible();
  await openPalette(page);
  await typeAndRun(page, 'web-1', /^WEB-1 Страница входа/);

  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/issues/WEB-1`);
  await expect(page.getByRole('dialog', { name: /WEB-1/ })).toBeVisible();
});

test('Команда и задача в одном списке', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Доска тормозит' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(projectHeading(page, 'TKT · Takt')).toBeVisible();
  await openPalette(page);
  await page.keyboard.type('доска');

  await expect(group(page, 'Задачи').getByRole('option', { name: /^TKT-2 / })).toBeVisible();
  await expect(palette(page).getByRole('option')).toHaveText([/^Доска$/, /TKT-2.*Доска тормозит/]);
  await expect(option(page, 'Доска')).toHaveAttribute('aria-selected', 'true');
});
