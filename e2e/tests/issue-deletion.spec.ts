import { expect, test } from '../fixtures';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

test('lead deletes an epic from the card, its children stay and the key is not reused', async ({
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
  // The epic is created second, so the child and the blocked task get the keys TKT-1 and TKT-3.
  const child = await createIssue(anna, acme, takt, { type: 'task', title: 'Дочерняя' });
  const epic = await createIssue(anna, acme, takt, { type: 'epic', title: 'Эпик' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Заблокированная' });
  expect([child.key, epic.key]).toEqual(['TKT-1', 'TKT-2']);
  await updateIssue(anna, acme, takt, 'TKT-1', { epicId: epic.id });
  const blocked = await anna.api.put(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/issues/TKT-3/blocker`,
    { headers: { Origin: APP_ORIGIN }, data: { reason: 'Ждём эпик', blockingIssueId: epic.id } },
  );
  expect(blocked.status()).toBe(200);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-2`);
  const card = page.getByRole('dialog');
  await card.getByRole('button', { name: 'Ещё действия' }).click();
  await page.getByRole('menuitem', { name: 'Удалить задачу' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Удалить задачу TKT-2?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Удалить' }).click();

  await expect(page.getByText('Задача TKT-2 удалена')).toBeVisible();
  await expect(page).toHaveURL(/\/p\/TKT\/backlog$/);
  const rows = page.getByRole('region', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows.filter({ hasText: 'TKT-2' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'TKT-1' })).toBeVisible();

  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const childCard = page.getByRole('dialog');
  await expect(childCard.getByRole('heading', { name: 'Дочерняя' })).toBeVisible();
  const epicValue = childCard
    .locator('dt')
    .filter({ hasText: /^Эпик$/ })
    .locator('xpath=following-sibling::dd[1]');
  await expect(epicValue).toHaveText('Без эпика');

  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-3`);
  const banner = page.getByRole('dialog').getByRole('region', { name: 'Заблокировано' });
  await expect(banner).toContainText('Ждём эпик');
  await expect(banner.getByRole('link')).toHaveCount(0);

  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-2`);
  await expect(page.getByText('Задача не найдена')).toBeVisible();

  const next = await createIssue(anna, acme, takt, { type: 'task', title: 'Новая' });
  expect(next.key).toBe('TKT-4');
});
