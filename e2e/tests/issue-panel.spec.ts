import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { expectOnTop } from '../support/on-top';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** Lets the page use the real clipboard. Returns a function that reads its text. */
async function openClipboard(page: Page) {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  return () => page.evaluate(() => navigator.clipboard.readText());
}

test('lead opens a card from the backlog, changes the properties and opens the link in a new tab', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI', storyPoints: 3 });
  await createIssue(anna, acme, takt, { type: 'story', title: 'Вторая', storyPoints: 5 });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const backlog = page.getByRole('region', { name: 'Бэклог' });
  const rows = backlog.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  const firstRow = rows.filter({ hasText: 'TKT-1' });
  await expect(rows).toHaveCount(2);
  await firstRow.click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog');
  await expect(card.getByRole('heading', { name: 'Настроить CI' })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(firstRow).toHaveAttribute('aria-current', 'true');

  await expect(card.getByText('Task', { exact: true }).first()).toBeAttached();
  await expect(card.getByText('TKT-1', { exact: true })).toBeVisible();
  await expect(card.getByRole('combobox', { name: 'Статус: Backlog' })).toBeVisible();
  await expect(card.getByRole('combobox', { name: 'Приоритет: Средний' })).toBeVisible();
  await expect(card.getByRole('combobox', { name: 'Оценка: 3' })).toBeVisible();
  await expect(card.getByRole('combobox', { name: 'Исполнитель: Не назначено' })).toBeVisible();
  await expect(card.getByRole('combobox', { name: 'Эпик: Без эпика' })).toBeVisible();
  await expect(card.getByText('Нет меток')).toBeVisible();
  await expect(card.getByRole('definition').filter({ hasText: 'Анна' })).toBeVisible();
  await expect(card.getByText('Не в спринте')).toBeVisible();

  await card.getByRole('combobox', { name: 'Статус: Backlog' }).click();
  await page.getByRole('option', { name: 'In Progress' }).click();
  await expect(card.getByRole('combobox', { name: 'Статус: In Progress' })).toBeVisible();

  await card.getByRole('combobox', { name: 'Приоритет: Средний' }).click();
  await page.getByRole('option', { name: 'Высокий' }).click();
  await expect(card.getByRole('combobox', { name: 'Приоритет: Высокий' })).toBeVisible();

  await expect(backlog.getByText('2 задачи · 8 SP')).toBeVisible();
  await card.getByRole('combobox', { name: 'Оценка: 3' }).click();
  // The saves of one issue go one after another, so the last one proves the earlier ones too.
  const pointsSaved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      response.url().endsWith('/issues/TKT-1') &&
      response.request().postDataJSON().storyPoints === 5,
  );
  await page.getByRole('option', { name: '5', exact: true }).click();
  await expect(card.getByRole('combobox', { name: 'Оценка: 5' })).toBeVisible();
  await expect(firstRow).toHaveText(/Настроить CI\s*5$/);
  await expect(backlog.getByText('2 задачи · 10 SP')).toBeVisible();

  expect((await pointsSaved).status()).toBe(200);

  const tab = await page.context().newPage();
  await tab.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const tabCard = tab.getByRole('dialog');
  await expect(tab.getByRole('region', { name: 'Бэклог' })).toBeVisible();
  await expect(tabCard.getByRole('heading', { name: 'Настроить CI' })).toBeVisible();
  await expect(tabCard.getByRole('combobox', { name: 'Статус: In Progress' })).toBeVisible();
  await expect(tabCard.getByRole('combobox', { name: 'Приоритет: Высокий' })).toBeVisible();
  await expect(tabCard.getByRole('combobox', { name: 'Оценка: 5' })).toBeVisible();
});

test('lead edits the title, the description and the criteria and sees them after a reload', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI', storyPoints: 3 });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-1`);

  const card = page.getByRole('dialog');
  const rows = page
    .getByRole('region', { name: 'Бэклог' })
    .getByRole('list', { name: 'Бэклог' })
    .getByRole('listitem');

  await card.getByRole('button', { name: 'Настроить CI' }).click();
  await card.getByRole('textbox', { name: 'Название' }).fill('Настроить CI в GitHub');
  await card.getByRole('button', { name: 'Сохранить' }).click();
  await expect(card.getByRole('heading', { name: 'Настроить CI в GitHub' })).toBeVisible();
  await expect(rows.filter({ hasText: 'TKT-1' })).toContainText('Настроить CI в GitHub');

  await card.getByRole('button', { name: 'Добавьте описание' }).click();
  const editor = card.getByRole('textbox', { name: 'Описание' });
  // The comment editor has the same toolbar, so the buttons are scoped to the description form.
  const descriptionForm = card
    .locator('form')
    .filter({ has: page.getByRole('textbox', { name: 'Описание' }) });
  await descriptionForm.getByRole('button', { name: 'Заголовок' }).click();
  await editor.pressSequentially('Контекст');
  await editor.press('Enter');
  await descriptionForm.getByRole('button', { name: 'Маркированный список' }).click();
  await editor.pressSequentially('Первый пункт');
  await editor.press('Enter');
  await editor.pressSequentially('Второй пункт');
  // A second Enter on an empty item leaves the list.
  await editor.press('Enter');
  await editor.press('Enter');
  await descriptionForm.getByRole('button', { name: 'Чек-лист' }).click();
  await editor.pressSequentially('Проверить логи');
  await editor.press('Enter');
  await editor.press('Enter');
  await descriptionForm.getByRole('button', { name: 'Ссылка' }).click();
  await page.getByRole('textbox', { name: 'Адрес ссылки' }).fill('https://example.com');
  await page.getByRole('button', { name: 'Применить' }).click();
  await descriptionForm.getByRole('button', { name: 'Сохранить' }).click();

  const description = card.locator('.ProseMirror');
  const verifyDescription = async () => {
    await expect(description.getByRole('heading', { name: 'Контекст' })).toBeVisible();
    await expect(description.locator('ul:not([data-type="taskList"]) > li')).toHaveText([
      'Первый пункт',
      'Второй пункт',
    ]);
    await expect(description.getByText('Проверить логи', { exact: true })).toBeVisible();
    await expect(description.getByRole('checkbox', { name: /Проверить логи/ })).not.toBeChecked();
    const link = description.getByRole('link', { name: 'https://example.com' });
    await expect(link).toHaveAttribute('href', 'https://example.com');
    await expect(link).toHaveAttribute('target', '_blank');
  };
  await verifyDescription();

  const addCriterion = card.getByRole('textbox', { name: 'Добавить критерий' });
  await addCriterion.fill('Сборка зелёная');
  await addCriterion.press('Enter');
  await expect(card.getByRole('checkbox', { name: 'Сборка зелёная' })).toBeVisible();
  await addCriterion.fill('Есть тесты');
  await addCriterion.press('Enter');
  await expect(card.getByRole('checkbox', { name: 'Есть тесты' })).toBeVisible();
  await card.getByRole('checkbox', { name: 'Сборка зелёная' }).click();
  await expect(card.getByRole('checkbox', { name: 'Сборка зелёная' })).toBeChecked();
  // Only the deletion sends one criterion that is done. The saves are queued, so it is the last one.
  const deletionSaved = page.waitForResponse((response) => {
    if (response.request().method() !== 'PATCH' || !response.url().endsWith('/issues/TKT-1')) {
      return false;
    }
    const criteria: { done: boolean }[] | undefined = response
      .request()
      .postDataJSON().acceptanceCriteria;
    return criteria?.length === 1 && criteria[0]!.done;
  });
  await card.getByRole('button', { name: 'Удалить критерий' }).nth(1).click();
  await expect(card.getByRole('checkbox', { name: 'Есть тесты' })).toBeHidden();
  expect((await deletionSaved).status()).toBe(200);

  await page.reload();
  await expect(card.getByRole('heading', { name: 'Настроить CI в GitHub' })).toBeVisible();
  await expect(rows.filter({ hasText: 'TKT-1' })).toContainText('Настроить CI в GitHub');
  await verifyDescription();
  await expect(card.getByRole('checkbox')).toHaveCount(2);
  await expect(card.getByRole('checkbox', { name: 'Сборка зелёная' })).toBeChecked();
  await expect(card.getByRole('checkbox', { name: 'Есть тесты' })).toBeHidden();
});

test('lead assigns a member, picks an epic and creates a label, and a removed member is unassigned', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  addProjectMember,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  const dina = await createAccount('Дина');
  await verifyEmail(dina);
  await joinOrganization(dina, acme, (emails) => inviteMembers(anna, acme, emails));
  const veraMembershipId = await membershipIdOf(anna, acme, vera);
  await addProjectMember(anna, acme, takt, { membershipId: veraMembershipId, role: 'member' });
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, dina),
    role: 'viewer',
  });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await createIssue(anna, acme, takt, { type: 'epic', title: 'Онбординг' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-1`);

  const card = page.getByRole('dialog');
  await card.getByRole('combobox', { name: 'Исполнитель: Не назначено' }).click();
  await expect(page.getByRole('option', { name: 'Вера', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Не назначено' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Анна', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Дина', exact: true })).toHaveCount(0);
  await page.getByRole('option', { name: 'Вера', exact: true }).click();
  await expect(card.getByRole('combobox', { name: 'Исполнитель: Вера' })).toBeVisible();

  await card.getByRole('combobox', { name: 'Эпик: Без эпика' }).click();
  await page.getByRole('option', { name: 'TKT-2 Онбординг' }).click();
  await expect(card.getByRole('combobox', { name: 'Эпик: TKT-2 Онбординг' })).toBeVisible();

  await card.getByRole('combobox', { name: 'Метки: Нет меток' }).click();
  await page.getByRole('combobox', { name: 'Найти метку' }).fill('backend');
  // The last save of the card. The earlier ones are queued before it.
  const labelSaved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' &&
      response.url().endsWith('/issues/TKT-1') &&
      response.request().postDataJSON().labelIds !== undefined,
  );
  await page.getByRole('option', { name: 'Создать метку «backend»' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: 'Найти метку' })).toBeHidden();
  await expect(card.getByText('backend', { exact: true })).toBeVisible();
  expect((await labelSaved).status()).toBe(200);

  const labels = await anna.api.get(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/labels`,
  );
  expect(await labels.text()).toContain('backend');

  const removed = await anna.api.delete(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/members/${veraMembershipId}`,
    { headers: { Origin: APP_ORIGIN } },
  );
  expect(removed.status()).toBe(204);

  await page.reload();
  await expect(card.getByRole('combobox', { name: 'Исполнитель: Не назначено' })).toBeVisible();
  await expect(card.getByRole('combobox', { name: 'Эпик: TKT-2 Онбординг' })).toBeVisible();
  await expect(card.getByText('backend', { exact: true })).toBeVisible();
});

test('lead opens and closes a card with the keyboard and sees a message for an unknown key', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Первая' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Вторая' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const backlog = page.getByRole('region', { name: 'Бэклог' });
  const rows = backlog.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  const firstRow = rows.filter({ hasText: 'TKT-1' });
  const secondRow = rows.filter({ hasText: 'TKT-2' });
  await expect(rows).toHaveCount(2);

  // Tab from the backlog heading reaches the list, which is one tab stop.
  await backlog.getByRole('heading', { name: 'Бэклог' }).click();
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(firstRow).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('ArrowDown');
  await expect(secondRow).toBeFocused();
  await page.keyboard.press('Enter');

  const card = page.getByRole('dialog');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-2`);
  await expect(card.getByRole('heading', { name: 'Вторая' })).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Вторая' })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(card).toBeHidden();
  await expect(secondRow).toBeFocused();

  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-99`);
  await expect(card.getByText('Задача не найдена')).toBeVisible();
  await expect(rows).toHaveCount(2);
});

test('implicit viewer sees a read-only card and the server refuses their changes', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  addProjectMember,
  inviteMembers,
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
  const members = await anna.api.get(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/members`,
  );
  const veraMember = ((await members.json()) as Array<{ userId: string; name: string }>).find(
    (member) => member.name === 'Вера',
  );
  expect(veraMember, 'Vera is not a project member').toBeDefined();
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await updateIssue(anna, acme, takt, 'TKT-1', {
    assigneeId: veraMember!.userId,
    acceptanceCriteria: [{ text: 'Есть тесты', done: false }],
  });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/TKT-1`);

  const card = page.getByRole('dialog');
  await expect(card.getByRole('heading', { name: 'Настроить CI' })).toBeVisible();
  await expect(card.getByRole('definition').filter({ hasText: 'Вера' })).toBeVisible();
  await expect(card.getByText('Есть тесты')).toBeVisible();
  await expect(card.getByRole('combobox')).toHaveCount(0);
  await expect(card.getByRole('textbox', { name: 'Добавить критерий' })).toBeHidden();
  await expect(card.getByRole('button', { name: 'Сохранить' })).toBeHidden();
  await expect(card.getByRole('checkbox', { name: 'Есть тесты' })).toBeDisabled();

  const response = await gleb.api.patch(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/TKT-1`,
    { headers: { Origin: APP_ORIGIN }, data: { title: 'Нельзя' } },
  );
  expect(response.status()).toBe(403);
});

test('C copies the key of the open card', async ({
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
  const readClipboard = await openClipboard(page);
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  await page.evaluate(() => navigator.clipboard.writeText(''));
  const card = page.getByRole('dialog', { name: /TKT-1/ });
  await expect(card.getByRole('heading', { name: 'Настроить CI' })).toBeVisible();

  await page.keyboard.press('c');

  await expect(page.getByText('Ключ TKT-1 скопирован')).toBeVisible();
  expect(await readClipboard()).toBe('TKT-1');
});

test('a card opened from the board copies the direct link of the issue', async ({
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
  const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
  await moveIssue(anna, acme, takt, issue.id, sprintId);
  await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить вход', ...dates });
  const page = await anna.openPage();
  const readClipboard = await openClipboard(page);
  await page.goto(`/o/${acme.slug}/p/TKT/board`);
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.getByRole('button').filter({ hasText: 'TKT-1' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/board/issues/TKT-1`);

  await page
    .getByRole('dialog', { name: /TKT-1/ })
    .getByRole('button', { name: 'Скопировать ссылку' })
    .click();

  await expect(page.getByText('Ссылка скопирована')).toBeVisible();
  expect(await readClipboard()).toBe(`${APP_ORIGIN}/o/${acme.slug}/p/TKT/issues/TKT-1`);
});

test('lead assigns a member with the keyboard only', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  addProjectMember,
  inviteMembers,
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog', { name: /TKT-1/ });
  await expect(card.getByRole('combobox', { name: 'Исполнитель: Не назначено' })).toBeVisible();

  await page.keyboard.press('a');
  const search = page.getByRole('combobox', { name: 'Найти участника' });
  await expect(search).toBeFocused();
  await page.keyboard.type('Вер');
  await expect(search).toHaveValue('Вер');
  await expect(page.getByRole('option', { name: 'Вера' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');

  const assignee = card.getByRole('combobox', { name: 'Исполнитель: Вера' });
  await expect(assignee).toBeVisible();
  await expect(assignee).toBeFocused();
});

test('each property key of the card opens its own list', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog', { name: /TKT-1/ });
  await expect(card.getByRole('combobox', { name: /^Статус:/ })).toBeVisible();

  const lists = [
    { key: 's', field: 'Статус', item: page.getByRole('option', { name: 'In Progress' }) },
    { key: 'p', field: 'Приоритет', item: page.getByRole('option', { name: 'Высокий' }) },
    { key: 'e', field: 'Оценка', item: page.getByRole('option', { name: '5', exact: true }) },
    { key: 'l', field: 'Метки', item: page.getByRole('combobox', { name: 'Найти метку' }) },
  ];
  for (const { key, field, item } of lists) {
    const trigger = card.getByRole('combobox', { name: new RegExp(`^${field}:`) });
    await page.keyboard.press(key);
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(item).toBeVisible();
    await expect(page.getByRole('listbox')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(item).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(card.getByRole('heading', { name: 'Настроить CI' })).toBeVisible();
  }
});

test('S scrolls a long card back to the status and opens its list', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await updateIssue(anna, acme, takt, 'TKT-1', {
    description: {
      type: 'doc',
      content: Array.from({ length: 40 }, (_, index) => ({
        type: 'paragraph',
        content: [{ type: 'text', text: `Абзац ${index + 1} ${'текст описания '.repeat(12)}` }],
      })),
    },
  });
  const page = await anna.openPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog', { name: /TKT-1/ });
  const status = card.getByRole('combobox', { name: /^Статус:/ });
  await expect(status).toBeVisible();
  await card.getByText('Комментариев пока нет').scrollIntoViewIfNeeded();
  await expect(card.getByText('Комментариев пока нет')).toBeInViewport();
  await expect(status).not.toBeInViewport();

  await page.keyboard.press('s');

  const option = page.getByRole('option', { name: 'In Progress' });
  await expect(status).toBeInViewport({ ratio: 1 });
  await expect(option).toBeInViewport({ ratio: 1 });
  // Neither the status nor its list is under the header of the card.
  await expectOnTop(status);
  await expectOnTop(option);
});

test('lead sees the key hints in the card', async ({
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
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog', { name: /TKT-1/ });

  const copyKey = card.getByRole('button', { name: 'Скопировать ключ' });
  await expect(copyKey.getByText('C', { exact: true })).toBeVisible();
  await expect(copyKey).toHaveAttribute('aria-keyshortcuts', 'C');
  for (const [field, letter] of [
    ['Исполнитель', 'A'],
    ['Статус', 'S'],
    ['Приоритет', 'P'],
    ['Оценка', 'E'],
    ['Метки', 'L'],
  ] as const) {
    await expect(
      card.getByRole('term').filter({ hasText: field }).getByText(letter, { exact: true }),
    ).toBeVisible();
    await expect(card.getByRole('combobox', { name: new RegExp(`^${field}:`) })).toHaveAttribute(
      'aria-keyshortcuts',
      letter,
    );
  }
});
