import { expect, test } from '../fixtures';
import { joinOrganization } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

test('lead creates issues from the quick field and sees them in order after a reload', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const backlog = page.getByRole('region', { name: 'Бэклог' });
  await expect(backlog.getByText('Бэклог пуст. Нажмите N, чтобы создать задачу')).toBeVisible();
  await expect(backlog.getByText('0 задач · 0 SP')).toBeVisible();

  await page.keyboard.press('n');
  const field = backlog.getByLabel('Новая задача');
  await expect(field).toBeFocused();

  await field.fill('/bug #5 Падает вход');
  await field.press('Enter');
  const rows = backlog.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveText(['Bug TKT-1 Падает вход 5']);
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();

  await field.fill('Настроить CI');
  await field.press('Enter');
  await expect(rows).toHaveText(['Bug TKT-1 Падает вход 5', 'Task TKT-2 Настроить CI']);
  await expect(backlog.getByText('2 задачи · 5 SP')).toBeVisible();

  await field.fill('#4 Обновить README');
  await field.press('Enter');
  await expect(backlog.getByText('Оценка может быть 1, 2, 3, 5, 8, 13 или 21')).toBeVisible();
  await expect(rows).toHaveCount(2);

  await page.reload();
  await expect(rows).toHaveText(['Bug TKT-1 Падает вход 5', 'Task TKT-2 Настроить CI']);
  await expect(
    page.getByRole('region', { name: 'Бэклог' }).getByText('2 задачи · 5 SP'),
  ).toBeVisible();
});

test('implicit viewer sees the backlog but cannot create issues', async ({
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
  await createIssue(anna, acme, takt, { type: 'story', title: 'Первая', storyPoints: 3 });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Вторая', storyPoints: 5 });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const backlog = page.getByRole('region', { name: 'Бэклог' });
  const rows = backlog.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveText(['Story TKT-1 Первая 3', 'Task TKT-2 Вторая 5']);
  await expect(backlog.getByText('2 задачи · 8 SP')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Создать задачу' })).toBeHidden();

  await page.keyboard.press('n');
  await expect(page.getByLabel('Новая задача')).toBeHidden();

  const response = await gleb.api.post(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues`,
    { headers: { Origin: APP_ORIGIN }, data: { type: 'task', title: 'Нельзя' } },
  );
  expect(response.status()).toBe(403);
});
