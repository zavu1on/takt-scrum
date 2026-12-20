import type { Page, Response } from '@playwright/test';
import { expect, test } from '../fixtures';
import { joinOrganization } from '../support/organization-members';

const paragraph = (text: string) => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});

/** Listens for one move request. Call it before the action that sends the request. */
function collectMoveResponse(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().includes('/backlog-position'),
  );
}

async function chooseType(page: Page, type: string) {
  await page.getByRole('button', { name: 'Тип', exact: true }).click();
  await page.getByRole('option', { name: type }).click();
  await page.keyboard.press('Escape');
}

test('lead filters the backlog by type and search, keeps the filter over reload and card, and resets it', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход', storyPoints: 3 });
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает экспорт', storyPoints: 5 });
  await createIssue(anna, acme, takt, {
    type: 'story',
    title: 'Вход через GitHub',
    storyPoints: 8,
  });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const backlog = page.getByRole('region', { name: 'Бэклог' });
  const rows = backlog.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Сбросить фильтры' })).toBeHidden();

  await chooseType(page, 'Bug');
  await expect(page.getByRole('button', { name: 'Тип · 1' })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await expect(backlog.getByText('2 из 3 задач · 8 SP')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Поиск по названию и ключу' }).fill('вход');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Падает вход');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Тип · 1' })).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Поиск по названию и ключу' })).toHaveValue(
    'вход',
  );
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Падает вход');

  await rows.first().click();
  await expect(page).toHaveURL(new RegExp(`/p/TKT/issues/TKT-1\\?`));
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Тип · 1' })).toBeVisible();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Падает вход');

  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(rows).toHaveCount(3);
  await expect(backlog.getByText('3 задачи · 16 SP')).toBeVisible();
  await expect(page.getByRole('searchbox', { name: 'Поиск по названию и ключу' })).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Сбросить фильтры' })).toBeHidden();
});

test('lead shows only the issues that are ready for a sprint', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Готовая' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Без критериев' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Пустая' });
  await updateIssue(anna, acme, takt, 'TKT-1', {
    storyPoints: 3,
    description: { type: 'doc', content: [paragraph('Описание')] },
    acceptanceCriteria: [{ text: 'Сборка зелёная', done: false }],
  });
  await updateIssue(anna, acme, takt, 'TKT-2', {
    storyPoints: 2,
    description: { type: 'doc', content: [paragraph('Описание')] },
  });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const rows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);

  const toggle = page.getByRole('button', { name: 'Готово к спринту' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('TKT-1');

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(rows).toHaveCount(3);
});

test('lead ranks a visible issue over a hidden one and the order holds after a reset and a reload', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Первая' });
  await createIssue(anna, acme, takt, { type: 'story', title: 'Вторая' });
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Третья' });
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Четвёртая' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const rows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveCount(4);
  await chooseType(page, 'Bug');
  await expect(rows).toHaveText([/TKT-1/, /TKT-3/, /TKT-4/]);

  const move = collectMoveResponse(page);
  await rows.filter({ hasText: 'TKT-4' }).focus();
  await page.keyboard.press('Alt+ArrowUp');
  await expect(rows).toHaveText([/TKT-1/, /TKT-4/, /TKT-3/]);
  expect((await move).status()).toBe(204);

  await page.getByRole('button', { name: 'Сбросить фильтры' }).click();
  await expect(rows).toHaveCount(4);
  await page.reload();
  await expect(rows).toHaveText([/TKT-1/, /TKT-4/, /TKT-2/, /TKT-3/]);
});

test('viewer filters the backlog by type', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  await createIssue(anna, acme, takt, { type: 'story', title: 'Вход через GitHub' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
  const rows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);

  await chooseType(page, 'Bug');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('TKT-1');
});
