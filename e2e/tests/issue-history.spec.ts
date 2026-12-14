import { expect, test } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

test('lead sees the history of the issue grow after edits and keeps the order after a reload', async ({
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

  const card = page.getByRole('dialog');
  await card.getByRole('tab', { name: 'История' }).click();
  await expect(card.getByText('Задача создана')).toBeVisible();

  await card.getByRole('combobox', { name: 'Приоритет: Средний' }).click();
  await page.getByRole('option', { name: 'Высокий' }).click();
  await expect(card.getByText('Приоритет: Средний → Высокий')).toBeVisible();

  await card.getByRole('combobox', { name: 'Метки: Нет меток' }).click();
  await page.getByRole('combobox', { name: 'Найти метку' }).fill('срочно');
  await page.getByRole('option', { name: 'Создать метку «срочно»' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: 'Найти метку' })).toBeHidden();
  await expect(card.getByText('Метки: +срочно')).toBeVisible();

  const entries = ['Задача создана', 'Приоритет: Средний → Высокий', 'Метки: +срочно'];
  const verifyOrder = async () => {
    for (const [index, text] of entries.entries()) {
      await expect(card.getByRole('listitem').nth(index)).toContainText(text);
    }
  };
  await verifyOrder();

  await page.reload();
  await card.getByRole('tab', { name: 'История' }).click();
  await verifyOrder();
});

test('implicit viewer sees that the assignee was released after leaving the project', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  addProjectMember,
  updateIssue,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  const veraMembershipId = await membershipIdOf(anna, acme, vera);
  await addProjectMember(anna, acme, takt, { membershipId: veraMembershipId, role: 'member' });
  const members = await anna.api.get(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/members`,
  );
  const veraUserId = ((await members.json()) as Array<{ userId: string; name: string }>).find(
    (member) => member.name === 'Вера',
  )?.userId;
  expect(veraUserId, 'Vera is not a project member').toBeDefined();
  await updateIssue(anna, acme, takt, 'TKT-1', { assigneeId: veraUserId! });

  const removed = await anna.api.delete(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/members/${veraMembershipId}`,
    { headers: { Origin: APP_ORIGIN } },
  );
  expect(removed.status()).toBe(204);

  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);

  const card = page.getByRole('dialog');
  await card.getByRole('tab', { name: 'История' }).click();
  const entry = card.getByRole('listitem').filter({ hasText: 'Исполнитель: Вера → Не назначено' });
  await expect(entry).toBeVisible();
  await expect(entry).toContainText('Анна');
});
