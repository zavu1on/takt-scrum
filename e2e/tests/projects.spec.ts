import type { Page } from '@playwright/test';
import { expect, test, type Account, type OrganizationSummary } from '../fixtures';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** Invites the member by email and accepts the invitation as them, all through the API. */
async function addMember(
  member: Account,
  organization: OrganizationSummary,
  invite: (emails: string[]) => Promise<void>,
) {
  await invite([member.user.email]);
  const list = await member.api.get(`${BACKEND_URL}/api/me/invitations`);
  const invitations = (await list.json()) as Array<{ id: string; organization: { slug: string } }>;
  const invitation = invitations.find((item) => item.organization.slug === organization.slug);
  expect(invitation, 'invitation is not listed').toBeDefined();
  const accepted = await member.api.post(
    `${BACKEND_URL}/api/me/invitations/${invitation!.id}/accept`,
    { headers: { Origin: APP_ORIGIN } },
  );
  expect(accepted.ok(), `accept failed: ${accepted.status()}`).toBe(true);
}

async function expectEmptyBacklogSection(page: Page) {
  const backlog = page.getByRole('region', { name: 'Бэклог' });
  await expect(backlog.getByRole('heading', { level: 2, name: 'Бэклог' })).toBeVisible();
  await expect(backlog.getByText('0 задач · 0 SP')).toBeVisible();
}

test('user creates a project from the sidebar and then one with a taken key', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);

  const sidebar = page.getByRole('region', { name: 'Проекты' });
  await sidebar.getByRole('button', { name: '+ Проект' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новый проект' });
  await dialog.getByLabel('Название').fill('Takt');
  await expect(dialog.getByLabel('Ключ')).toHaveValue('TKT');
  await expect(dialog.getByText('Ключ свободен')).toBeVisible();
  await dialog.getByRole('button', { name: 'Создать', exact: true }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: 'TKT · Takt' })).toBeVisible();
  await expectEmptyBacklogSection(page);
  await expect(sidebar.getByRole('link', { name: /TKT/ })).toBeVisible();

  await sidebar.getByRole('link', { name: 'Проекты' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/projects`);
  await expect(page.getByRole('tab', { name: 'Недавние', selected: true })).toBeVisible();
  await expect(page.getByRole('tabpanel').getByRole('link', { name: /TKT/ })).toBeVisible();

  await sidebar.getByRole('button', { name: '+ Проект' }).click();
  await dialog.getByLabel('Название').fill('Takt');
  await expect(dialog.getByText('Ключ TKT занят')).toBeVisible();
  await dialog.getByRole('button', { name: 'Использовать TKTA' }).click();
  await expect(dialog.getByLabel('Ключ')).toHaveValue('TKTA');
  await expect(dialog.getByText('Ключ свободен')).toBeVisible();
  await dialog.getByRole('button', { name: 'Создать', exact: true }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKTA/backlog`);
  await expect(sidebar.getByRole('link', { name: /TKTA/ })).toBeVisible();
});

test('user stars projects and opens them, which changes the favorites and the recent order', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createProject(anna, acme, { name: 'Web', key: 'WEB' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/projects`);

  const panel = page.getByRole('tabpanel');
  const sidebarLinks = page.getByRole('region', { name: 'Проекты' }).getByRole('listitem');
  await expect(panel.getByRole('link')).toHaveText([/WEB/, /TKT/]);

  await panel
    .getByRole('listitem')
    .filter({ hasText: 'WEB' })
    .getByRole('button', { name: 'Добавить в избранное' })
    .click();
  await expect(
    panel.getByRole('button', { name: 'Убрать из избранного', pressed: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Избранные' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/projects?tab=favorites`);
  await expect(panel.getByRole('link')).toHaveText([/WEB/]);
  await expect(sidebarLinks).toHaveText([/WEB/, /TKT/]);

  await page.getByRole('tab', { name: 'Недавние' }).click();
  await panel.getByRole('link', { name: /TKT/ }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  await expectEmptyBacklogSection(page);

  await page
    .getByRole('region', { name: 'Проекты' })
    .getByRole('link', { name: 'Проекты' })
    .click();
  await expect(panel.getByRole('link')).toHaveText([/TKT/, /WEB/]);

  await panel.getByRole('link', { name: /TKT/ }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/backlog`);
  const favoriteSaved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' && response.url().endsWith('/projects/TKT/favorite'),
  );
  await page.getByRole('button', { name: 'Добавить в избранное' }).click();
  await expect(
    page.getByRole('button', { name: 'Убрать из избранного', pressed: true }),
  ).toBeVisible();
  await expect(sidebarLinks).toHaveText([/TKT/, /WEB/]);
  expect((await favoriteSaved).ok()).toBe(true);

  await page.goto(`/o/${acme.slug}/projects?tab=favorites`);
  await expect(panel.getByRole('link')).toHaveText([/TKT/, /WEB/]);
});

test('member sees no create buttons when members cannot create projects, but sees the projects', async ({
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
  const flag = await anna.api.patch(`${BACKEND_URL}/api/organizations/${acme.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { membersCanCreateProjects: false },
  });
  expect(flag.ok(), `flag update failed: ${flag.status()}`).toBe(true);
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await addMember(vera, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}/projects`);

  await expect(page.getByRole('tabpanel').getByRole('link', { name: /TKT/ })).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Проект' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Создать проект' })).toBeHidden();
});
