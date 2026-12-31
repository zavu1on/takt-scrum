import type { Locator, Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type IssueSummary,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { walkFocus } from '../support/focus';
import { tabTo } from '../support/keyboard';
import { cardIn, createSprint, moveIssue, startSprint } from '../support/sprint-board';

// Monday, 10:00 in Moscow: the check-in button shows on a working day of a running sprint.
test.use({ now: '2027-01-11T07:00:00Z' });

test.describe.configure({ mode: 'parallel' });

const DATES = { startDate: '2027-01-11', endDate: '2027-01-24' };

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const backlogRows = (page: Page) =>
  page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
const column = (page: Page, name: string) =>
  page.getByRole('region', { name: new RegExp(`^${name}`) });

/** Puts the issue into a new running sprint. */
async function runSprint(
  anna: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issue: IssueSummary,
) {
  const sprintId = await createSprint(anna, organization, project, 'Спринт 1', DATES);
  await moveIssue(anna, organization, project, issue.id, sprintId);
  await startSprint(anna, organization, project, sprintId, { goal: 'Запустить', ...DATES });
}

/** Waits for the save of a move: the list changes before the server answers. */
const saved = (page: Page, path: string) =>
  page.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().endsWith(path),
  );

for (const theme of ['light', 'dark'] as const) {
  test(`every element reached by Tab has a visible focus: ${theme} theme`, async ({
    page: guest,
    createAccount,
    createOrganization,
    createProject,
    createIssue,
    updateIssue,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const task = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
    await createIssue(anna, acme, takt, { type: 'story', title: 'Оплата заказа' });
    const me = (await (await anna.api.get('http://localhost:5000/api/me')).json()) as {
      id: string;
    };
    await updateIssue(anna, acme, takt, task.key, { assigneeId: me.id });
    await runSprint(anna, acme, takt, task);
    const page = await anna.openPage();

    const walk = async (on: Page, path: string, ready: Locator, expected: Locator[]) => {
      await on.emulateMedia({ colorScheme: theme });
      await on.goto(path);
      await expect(ready).toBeVisible();
      const html = on.locator('html');
      if (theme === 'dark') await expect(html).toHaveClass(/\bdark\b/);
      else await expect(html).not.toHaveClass(/\bdark\b/);
      const { reached, weak } = await walkFocus(on);
      expect(weak, `${path}, ${theme} theme: focus below 3:1`).toEqual([]);
      expect(reached.length, `${path}: elements reached`).toBeGreaterThanOrEqual(expected.length);
      // Proves that the walk went through the whole page, not only through its start.
      for (const element of expected) {
        await expect(element).toHaveAttribute('data-focus-walked', 'true');
      }
    };
    const search = page.getByRole('combobox', { name: 'Поиск задач' });
    const userMenu = page.getByRole('banner').getByRole('button', { name: 'Анна' });

    await walk(guest, '/login', guest.getByRole('heading', { name: 'Вход' }), [
      guest.getByLabel('Email'),
      guest.getByLabel('Пароль', { exact: true }),
      button(guest, 'Показать пароль'),
      button(guest, 'Войти'),
      link(guest, 'Забыли пароль?'),
      link(guest, 'Создать аккаунт'),
    ]);
    await walk(page, `/o/${acme.slug}`, page.getByRole('link', { name: /Форма входа/ }), [
      search,
      userMenu,
      link(page, 'Главная'),
      page.getByRole('link', { name: /Форма входа/ }),
      button(page, 'Чек-ин: TKT, Спринт 1'),
    ]);
    await walk(page, `/o/${acme.slug}/p/TKT/backlog`, backlogRows(page).first(), [
      search,
      userMenu,
      link(page, 'Доска'),
      button(page, 'Создать спринт'),
      backlogRows(page).first(),
    ]);
    await walk(page, `/o/${acme.slug}/p/TKT/board`, cardIn(column(page, 'To Do'), 'TKT-1'), [
      search,
      userMenu,
      link(page, 'Бэклог'),
      cardIn(column(page, 'To Do'), 'TKT-1'),
    ]);
    // Holds the button of a dangerous action.
    await walk(page, '/me/account', button(page, 'Удалить аккаунт'), [
      userMenu,
      link(page, 'Профиль'),
      button(page, 'Удалить аккаунт'),
    ]);
  });
}

test('the walk reports every element when the indicator is too weak', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  await page.addStyleTag({
    content: `*:focus-visible, *:focus-visible::after, [data-slot="input-group"]:focus-within {
      outline: none !important;
      box-shadow: 0 0 0 3px rgb(128 128 128 / 0.1) !important;
      border-color: transparent !important;
    }`,
  });

  const { reached, weak } = await walkFocus(page);

  expect(reached.length).toBeGreaterThanOrEqual(6);
  expect(weak).toEqual(reached);
});

test('the backlog works with the keyboard only', async ({
  createAccount,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Первая' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Вторая' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  const rows = backlogRows(page);
  await expect(rows).toHaveText([/TKT-1/, /TKT-2/]);
  const second = rows.filter({ hasText: 'TKT-2' });

  await tabTo(page, rows.filter({ hasText: 'TKT-1' }));
  await page.keyboard.press('ArrowDown');
  await expect(second).toBeFocused();
  const move = saved(page, '/backlog-position');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(rows).toHaveText([/TKT-2/, /TKT-1/]);
  expect((await move).status()).toBe(204);
  await expect(second).toBeFocused();

  await page.keyboard.press('Enter');
  const card = page.getByRole('dialog', { name: /Вторая/ });
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(second).toBeFocused();

  await page.reload();
  await expect(rows).toHaveText([/TKT-2/, /TKT-1/]);
});

test('the board works with the keyboard only', async ({
  createAccount,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
  await runSprint(anna, acme, takt, issue);
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  const moved = cardIn(column(page, 'In Progress'), 'TKT-1');

  await tabTo(page, cardIn(column(page, 'To Do'), 'TKT-1'));
  const move = saved(page, '/board-status');
  await page.keyboard.press('Shift+ArrowRight');
  await expect(moved).toBeFocused();
  expect((await move).status()).toBe(204);

  await page.keyboard.press('Enter');
  const card = page.getByRole('dialog', { name: /Форма входа/ });
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(moved).toBeFocused();

  await page.reload();
  await expect(moved).toBeVisible();
});

test('the title of the tab follows the page and the open card', async ({
  page: guest,
  createAccount,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
  await runSprint(anna, acme, takt, issue);

  await guest.goto('/login');
  await expect(guest).toHaveTitle('Вход · Takt');

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await expect(page).toHaveTitle('Доска · TKT · Takt');
  await tabTo(page, cardIn(column(page, 'To Do'), 'TKT-1'));
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('TKT-1 · Takt');
  await page.keyboard.press('Escape');
  await expect(page).toHaveTitle('Доска · TKT · Takt');
  await link(page, 'Бэклог').click();
  await expect(page).toHaveTitle('Бэклог · TKT · Takt');
});
