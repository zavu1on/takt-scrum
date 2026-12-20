import type { Account, OrganizationSummary, ProjectSummary } from '../fixtures';
import { expect, test } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** Moves a `YYYY-MM-DD` day by a number of days. The dates are calendar days, so UTC is safe. */
function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Today in the time zone of the organization, because the server computes the default dates there. */
async function todayInOrganization(account: Account, organization: OrganizationSummary) {
  const response = await account.api.get(`${BACKEND_URL}/api/organizations/${organization.id}`);
  expect(response.ok(), 'organization was not loaded').toBe(true);
  const { timezone } = (await response.json()) as { timezone: string };
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(new Date());
}

async function createSprintViaApi(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  sprint: { name: string; startDate: string; endDate: string },
) {
  const response = await account.api.post(
    `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/sprints`,
    { headers: { Origin: APP_ORIGIN }, data: sprint },
  );
  expect(response.status(), 'sprint was not created').toBe(201);
}

test('lead creates two sprints from the dialog and sees them above the backlog', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const today = await todayInOrganization(anna, acme);
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const backlog = page.getByRole('region', { name: 'Бэклог' });
  await expect(backlog).toBeVisible();
  await expect(page.getByRole('button', { name: /^Спринт/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Создать спринт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новый спринт' });
  await expect(dialog.getByLabel('Название')).toHaveValue('Спринт 1');
  await expect(dialog.getByLabel('Начало')).toHaveValue(today);
  const firstEnd = addDays(today, 13);
  await expect(dialog.getByLabel('Конец')).toHaveValue(firstEnd);
  await dialog.getByRole('button', { name: 'Создать' }).click();
  await expect(dialog).toBeHidden();

  const sprint1 = page.getByRole('region', { name: /^Спринт 1 / });
  await expect(sprint1).toBeVisible();
  await expect(sprint1.getByText('0 задач · 0 SP')).toBeVisible();
  await expect(sprint1.getByText('В спринте пока нет задач')).toBeVisible();
  const sections = page.getByRole('region', { name: /^(Спринт|Релиз|Бэклог)/ });
  await expect(sections.nth(0)).toContainText('Спринт 1');
  await expect(sections.nth(1)).toContainText('Бэклог');

  await page.getByRole('button', { name: 'Создать спринт' }).click();
  await expect(dialog.getByLabel('Название')).toHaveValue('Спринт 2');
  await expect(dialog.getByLabel('Начало')).toHaveValue(addDays(firstEnd, 1));
  await dialog.getByLabel('Название').fill('Релиз 1.0');
  await dialog.getByRole('button', { name: 'Создать' }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByRole('region', { name: /^Релиз 1\.0 / })).toBeVisible();
  await expect(sections.nth(0)).toContainText('Спринт 1');
  await expect(sections.nth(1)).toContainText('Релиз 1.0');
  await expect(sections.nth(2)).toContainText('Бэклог');
});

test('lead collapses and expands a sprint section, which is expanded again after a reload', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const today = await todayInOrganization(anna, acme);
  await createSprintViaApi(anna, acme, takt, {
    name: 'Спринт 1',
    startDate: today,
    endDate: addDays(today, 13),
  });
  await createSprintViaApi(anna, acme, takt, {
    name: 'Спринт 2',
    startDate: addDays(today, 14),
    endDate: addDays(today, 27),
  });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const sprint1 = page.getByRole('region', { name: /^Спринт 1 / });
  const header = sprint1.getByRole('button', { name: /^Спринт 1 / });
  const emptyText = sprint1.getByText('В спринте пока нет задач');
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(emptyText).toBeInViewport();

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');
  await expect(emptyText).not.toBeInViewport();
  await expect(emptyText.locator('xpath=ancestor::*[@inert]')).toHaveCount(1);
  await expect(header).toBeVisible();
  await expect(sprint1.getByText('0 задач · 0 SP')).toBeVisible();

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(emptyText).toBeInViewport();

  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'false');

  await page.reload();
  const reloaded = page.getByRole('region', { name: /^Спринт 1 / });
  await expect(reloaded.getByRole('button', { name: /^Спринт 1 / })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(reloaded.getByText('В спринте пока нет задач')).toBeInViewport();
});

test('member with the Scrum Master role creates a sprint', async ({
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
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
    scrumRole: 'scrum_master',
  });

  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
  await page.getByRole('button', { name: 'Создать спринт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новый спринт' });
  await expect(dialog.getByLabel('Название')).toHaveValue('Спринт 1');
  await dialog.getByRole('button', { name: 'Создать' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: /^Спринт 1 / })).toBeVisible();
});
