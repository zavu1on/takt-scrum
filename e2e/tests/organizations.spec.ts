import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { expect, test, TEST_PASSWORD, type Account, type OrganizationSummary } from '../fixtures';
import { extractLink, waitForMail } from '../support/mailpit';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** Signs up Anna, confirms her email and walks the wizard through steps 1 and 2. Ends on step 3. */
async function reachFirstProjectStep(page: Page) {
  const email = `user-${randomUUID()}@example.com`;

  await page.goto('/signup');
  await page.getByLabel('Имя').fill('Анна');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click();

  await expect(page).toHaveURL('/onboarding');
  // «Пропустить» is shown only to a user with a confirmed email, so Anna confirms it first.
  await page.goto(extractLink(await waitForMail(email, 'Подтвердите email в Takt')));
  await expect(page.getByText('Email подтверждён')).toBeVisible();
  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Приглашения' })).toBeVisible();
  await page.getByRole('link', { name: 'Создать организацию' }).click();

  await expect(page).toHaveURL('/onboarding/new');
  await expect(page.getByText('Шаг 1 из 3. Организация')).toBeVisible();
  await page.getByLabel('Название').fill('Acme');

  // The address is globally unique, so a database that already has «acme» offers «acme-N».
  const slugField = page.getByLabel('Адрес');
  await expect(page.getByText(/Адрес свободен|Адрес acme занят/)).toBeVisible();
  const suggestion = page.getByRole('button', { name: /Использовать acme-\d+/ });
  if (await suggestion.isVisible()) await suggestion.click();
  await expect(page.getByText('Адрес свободен')).toBeVisible();
  await expect(slugField).toHaveValue(/^acme(-\d+)?$/);
  const slug = await slugField.inputValue();

  await page.getByRole('button', { name: 'Создать', exact: true }).click();

  await expect(page).toHaveURL(`/onboarding/new/${slug}/colleagues`);
  await expect(page.getByText('Шаг 2 из 3. Коллеги')).toBeVisible();
  await page.getByRole('button', { name: 'Пропустить' }).click();

  await expect(page).toHaveURL(`/onboarding/new/${slug}/project`);
  await expect(page.getByText('Шаг 3 из 3. Первый проект')).toBeVisible();
  return { email, slug };
}

test('new user signs up, creates the organization Acme, skips colleagues and the first project and is its owner', async ({
  page,
}) => {
  const { email, slug } = await reachFirstProjectStep(page);
  await page.getByRole('button', { name: 'Пропустить' }).click();

  await expect(page).toHaveURL(`/o/${slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();

  await page.goto(`/o/${slug}/settings/members`);
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toBeVisible();
  await expect(row.getByText('Владелец')).toBeVisible();

  await page.goto(`/o/${slug}/settings/invitations`);
  await expect(page.getByText('Приглашений пока нет', { exact: true })).toBeVisible();

  await page.goto(`/o/${slug}/projects`);
  await expect(page.getByRole('link', { name: /TKT/ })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Создать проект' }).first()).toBeVisible();
});

test('new user creates the first project Takt in the wizard and becomes its Lead', async ({
  page,
}) => {
  const { slug } = await reachFirstProjectStep(page);
  await expect(page.getByText('Проект объединяет бэклог и спринты команды')).toBeVisible();
  await page.getByLabel('Название').fill('Takt');
  await expect(page.getByLabel('Ключ')).toHaveValue('TKT');
  await expect(page.getByText('Ключ свободен')).toBeVisible();
  await page.getByRole('button', { name: 'Создать', exact: true }).click();

  await expect(page).toHaveURL(`/o/${slug}/p/TKT/backlog`);

  const organizations = await page.request.get(`${BACKEND_URL}/api/organizations`);
  const organization = ((await organizations.json()) as OrganizationSummary[]).find(
    (item) => item.slug === slug,
  );
  expect(organization, 'organization is not listed').toBeDefined();
  const project = await page.request.get(
    `${BACKEND_URL}/api/organizations/${organization!.id}/projects/TKT`,
  );
  expect(project.ok(), `project request failed: ${project.status()}`).toBe(true);
  expect(((await project.json()) as { myRole: string }).myRole).toBe('lead');
});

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

test('the only member is asked to invite the team and goes to the invitations', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/settings/members`);
  const main = page.getByRole('main');
  const row = main.getByRole('row').filter({ hasText: anna.user.email });
  await expect(row.getByText('Вы', { exact: true })).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Пригласите команду' })).toBeVisible();
  await expect(main.getByRole('searchbox')).toHaveCount(0);
  await expect(main.getByRole('combobox')).toHaveCount(0);

  await main.getByRole('link', { name: 'Пригласить коллег' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/settings/invitations`);
  await expect(page.getByText('Приглашений пока нет', { exact: true })).toBeVisible();
});

test('owner transfers the ownership to a member and can leave the organization', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  await addMember(boris, acme, (emails) => inviteMembers(anna, acme, emails));

  const annaPage = await anna.openPage();
  await annaPage.goto(`/o/${acme.slug}/settings/general`);
  await expect(annaPage.getByRole('button', { name: 'Покинуть организацию' })).toBeHidden();
  await annaPage.getByRole('button', { name: 'Передать владение' }).click();

  const dialog = annaPage.getByRole('alertdialog', { name: 'Передать владение' });
  await dialog.getByRole('combobox', { name: 'Новый владелец' }).click();
  await annaPage.getByRole('option', { name: new RegExp(boris.user.email) }).click();
  await dialog.getByRole('button', { name: 'Передать', exact: true }).click();

  await expect(annaPage.getByRole('button', { name: 'Покинуть организацию' })).toBeVisible();
  await expect(annaPage.getByRole('button', { name: 'Передать владение' })).toBeHidden();

  await annaPage.goto(`/o/${acme.slug}/settings/members`);
  const borisRow = annaPage.getByRole('row').filter({ hasText: boris.user.email });
  await expect(borisRow.getByText('Владелец')).toBeVisible();

  const borisPage = await boris.openPage();
  await borisPage.goto(`/o/${acme.slug}/settings/general`);
  await expect(borisPage.getByRole('button', { name: 'Передать владение' })).toBeVisible();

  await annaPage.goto(`/o/${acme.slug}/settings/general`);
  await annaPage.getByRole('button', { name: 'Покинуть организацию' }).click();
  await annaPage
    .getByRole('alertdialog', { name: 'Покинуть организацию «Acme»?' })
    .getByRole('button', { name: 'Покинуть', exact: true })
    .click();
  await expect(annaPage).toHaveURL('/onboarding');
});

test('member leaves Acme after the confirmation and lands in Beta', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  await addMember(boris, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await boris.openPage();
  await page.goto(`/o/${acme.slug}/settings/general`);
  await page.getByRole('button', { name: 'Покинуть организацию' }).click();
  await page
    .getByRole('alertdialog', { name: 'Покинуть организацию «Acme»?' })
    .getByRole('button', { name: 'Покинуть', exact: true })
    .click();

  await expect(page).toHaveURL(`/o/${beta.slug}`);
  await expect(page.getByRole('heading', { name: 'Beta' })).toBeVisible();
  await page.getByRole('button', { name: /^Beta/ }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByText('Beta', { exact: true })).toBeVisible();
  await expect(menu.getByText('Acme', { exact: true })).toBeHidden();
});

test('signing in opens the organization that was visited last', async ({
  page,
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');

  const visitor = await anna.openPage();
  await visitor.goto(`/o/${acme.slug}`);
  await expect(visitor.getByRole('heading', { name: 'Acme' })).toBeVisible();
  await visitor.goto(`/o/${beta.slug}`);
  await expect(visitor.getByRole('heading', { name: 'Beta' })).toBeVisible();
  // The visit is saved by a request after the page opens, so wait until the list reflects it.
  await expect
    .poll(async () => {
      const list = await anna.api.get(`${BACKEND_URL}/api/organizations`);
      return ((await list.json()) as OrganizationSummary[])[0]?.slug;
    })
    .toBe(beta.slug);

  await page.goto('/login');
  await page.getByLabel('Email').fill(anna.user.email);
  await page.getByLabel('Пароль', { exact: true }).fill(anna.user.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page).toHaveURL(`/o/${beta.slug}`);
});
