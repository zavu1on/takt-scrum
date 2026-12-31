import { expect, test } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
test('lead adds an organization member to the project, changes the roles and removes them', async ({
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
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name: 'Настройки' })
    .click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/settings`);
  const table = page.getByRole('table', { name: 'Участники проекта' });
  const annaRow = table.getByRole('row').filter({ hasText: anna.user.email });
  await expect(annaRow.getByText('Вы', { exact: true })).toBeVisible();
  await expect(annaRow.getByRole('combobox', { name: 'Роль: Анна', exact: true })).toHaveText(
    'Lead',
  );

  await page.getByRole('button', { name: 'Добавить участника' }).click();
  const dialog = page.getByRole('dialog', { name: 'Добавить участника' });
  await dialog.getByRole('combobox', { name: 'Участник' }).click();
  await page.getByRole('option', { name: new RegExp(vera.user.email) }).click();
  await dialog.getByRole('combobox', { name: 'Роль', exact: true }).click();
  await page.getByRole('option', { name: 'Viewer' }).click();
  await dialog.getByRole('combobox', { name: 'Скрам-роль' }).click();
  await page.getByRole('option', { name: 'Product Owner' }).click();
  await dialog.getByRole('button', { name: 'Добавить', exact: true }).click();

  await expect(dialog).toBeHidden();
  const veraRow = table.getByRole('row').filter({ hasText: vera.user.email });
  await expect(veraRow.getByRole('combobox', { name: 'Роль: Вера', exact: true })).toHaveText(
    'Viewer',
  );
  await expect(veraRow.getByRole('combobox', { name: 'Скрам-роль: Вера', exact: true })).toHaveText(
    'Product Owner',
  );

  // The two changes are sent independently, so each of them is awaited before the reload.
  const changed = (field: 'role' | 'scrumRole') =>
    page.waitForResponse(
      (response) =>
        response.request().method() === 'PATCH' &&
        response.url().includes('/projects/TKT/members/') &&
        response.request().postDataJSON()[field] !== undefined,
    );
  const roleSaved = changed('role');
  await veraRow.getByRole('combobox', { name: 'Роль: Вера', exact: true }).click();
  await page.getByRole('option', { name: 'Member' }).click();
  await expect(veraRow.getByRole('combobox', { name: 'Роль: Вера', exact: true })).toHaveText(
    'Member',
  );
  const scrumRoleSaved = changed('scrumRole');
  await veraRow.getByRole('combobox', { name: 'Скрам-роль: Вера', exact: true }).click();
  await page.getByRole('option', { name: 'Scrum Master' }).click();
  await expect(veraRow.getByRole('combobox', { name: 'Скрам-роль: Вера', exact: true })).toHaveText(
    'Scrum Master',
  );
  expect((await roleSaved).ok()).toBe(true);
  expect((await scrumRoleSaved).ok()).toBe(true);

  await page.reload();
  await expect(veraRow.getByRole('combobox', { name: 'Роль: Вера', exact: true })).toHaveText(
    'Member',
  );
  await expect(veraRow.getByRole('combobox', { name: 'Скрам-роль: Вера', exact: true })).toHaveText(
    'Scrum Master',
  );

  await veraRow.getByRole('button', { name: 'Убрать из проекта: Вера' }).click();
  await page
    .getByRole('alertdialog', { name: 'Убрать Вера из проекта?' })
    .getByRole('button', { name: 'Убрать', exact: true })
    .click();
  await expect(veraRow).toBeHidden();
  await expect(annaRow).toBeVisible();
});

test('organization member outside the project sees the members without any actions', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
  await page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name: 'Настройки' })
    .click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/settings`);
  await expect(
    page
      .getByRole('navigation', { name: 'Разделы проекта' })
      .getByRole('link', { name: 'Настройки' }),
  ).toHaveAttribute('aria-current', 'page');

  const table = page.getByRole('table', { name: 'Участники проекта' });
  const annaRow = table.getByRole('row').filter({ hasText: anna.user.email });
  await expect(annaRow).toBeVisible();
  await expect(annaRow.getByText('Lead', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Добавить участника' })).toBeHidden();
  await expect(page.getByRole('main').getByRole('combobox')).toBeHidden();
  await expect(page.getByRole('button', { name: /Убрать из проекта/ })).toBeHidden();

  const response = await gleb.api.get(`${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT`);
  expect(response.status()).toBe(200);
  const project = (await response.json()) as { access: { role: string; scrumRole: string | null } };
  expect(project.access.role).toBe('viewer');
});

test('the only lead cannot lower their own role', async ({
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
  await page.goto(`/o/${acme.slug}/p/TKT/settings`);
  const roleSelect = page.getByRole('combobox', { name: 'Роль: Анна', exact: true });
  await expect(roleSelect).toHaveText('Lead');
  await roleSelect.click();
  await page.getByRole('option', { name: 'Member' }).click();

  await expect(page.getByText('В проекте должен остаться хотя бы один Lead')).toBeVisible();
  await expect(roleSelect).toHaveText('Lead');
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Роль: Анна', exact: true })).toHaveText('Lead');
});

test('a member removed from the organization disappears from the members of the project', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  inviteMembers,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const tkt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  const veraMembershipId = await membershipIdOf(anna, acme, vera);
  await addProjectMember(anna, acme, tkt, { membershipId: veraMembershipId, role: 'member' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/settings`);
  await expect(
    page.getByRole('table', { name: 'Участники проекта' }).getByRole('row').filter({
      hasText: vera.user.email,
    }),
  ).toBeVisible();

  await page.goto(`/o/${acme.slug}/settings/members`);
  await page.getByRole('button', { name: 'Удалить из организации: Вера' }).click();
  // The open dialog hides the table from role locators, so the row looks gone before the answer.
  const removed = page.waitForResponse(
    (response) =>
      response.request().method() === 'DELETE' &&
      response.url().endsWith(`/organizations/${acme.id}/members/${veraMembershipId}`),
  );
  await page.getByRole('alertdialog').getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(page.getByRole('row').filter({ hasText: vera.user.email })).toBeHidden();
  expect((await removed).ok()).toBe(true);

  await page.goto(`/o/${acme.slug}/p/TKT/settings`);
  const table = page.getByRole('table', { name: 'Участники проекта' });
  await expect(table.getByRole('row').filter({ hasText: anna.user.email })).toBeVisible();
  await expect(table.getByRole('row').filter({ hasText: vera.user.email })).toBeHidden();
});
