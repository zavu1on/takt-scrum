import { randomUUID } from 'node:crypto';
import { expect, test, TEST_PASSWORD } from '../fixtures';
import { waitForInvitation } from '../support/mailpit';

const inviteeEmail = () => `vera-${randomUUID()}@example.com`;

test('admin invites a new address, the mail link opens sign-up with a locked email and joins Acme', async ({
  page,
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const veraEmail = inviteeEmail();
  await inviteMembers(anna, acme, [veraEmail]);

  const { mail, link } = await waitForInvitation(veraEmail, 'Анна', 'Acme');
  expect(mail.subject).toBe('Анна приглашает вас в Acme в Takt');
  expect(mail.text).toContain('Анна приглашает вас в организацию Acme');
  expect(mail.text).toContain('Ссылка действует 7 дней');

  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Анна приглашает вас в Acme' })).toBeVisible();
  await page.getByRole('link', { name: 'Зарегистрироваться' }).click();

  await expect(page.getByLabel('Email')).toHaveValue(veraEmail);
  await expect(page.getByLabel('Email')).toHaveJSProperty('readOnly', true);
  await page.getByLabel('Имя').fill('Вера');
  await page.getByLabel('Пароль', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();

  const members = await anna.api.get(`http://localhost:5000/api/organizations/${acme.id}/members`);
  expect(JSON.stringify(await members.json())).toContain(veraEmail);
});

test('existing user sees the badge on the organization switcher and accepts the invitation', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  const beta = await createOrganization(vera, 'Beta');
  await inviteMembers(anna, acme, [vera.user.email]);

  const page = await vera.openPage();
  await page.goto(`/o/${beta.slug}`);
  const switcher = page.getByRole('button', { name: /^Beta/ });
  await expect(switcher).toContainText('1');
  await switcher.click();

  await expect(page.getByRole('menu').getByText('Acme', { exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Принять' }).click();

  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
});

test('another account signs out through the invitation page and accepts with the invited one', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const vera = await createAccount('Вера');
  await inviteMembers(anna, acme, [vera.user.email]);
  const { link } = await waitForInvitation(vera.user.email, 'Анна', 'Acme');
  const { pathname } = new URL(link);

  const gleb = await createAccount('Глеб');
  const glebPage = await gleb.openPage();
  await glebPage.goto(link);
  await expect(glebPage.getByText(`адресовано ${vera.user.email}`)).toBeVisible();
  await glebPage.getByRole('button', { name: 'Выйти и сменить аккаунт' }).click();

  await expect(glebPage).toHaveURL(`/login?redirectTo=${encodeURIComponent(pathname)}`);
  await glebPage.getByLabel('Email').fill(vera.user.email);
  await glebPage.getByLabel('Пароль', { exact: true }).fill(vera.user.password);
  await glebPage.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(glebPage).toHaveURL(pathname);
  await glebPage.getByRole('button', { name: 'Принять' }).click();
  await expect(glebPage).toHaveURL(`/o/${acme.slug}`);
  await expect(glebPage.getByRole('heading', { name: 'Acme' })).toBeVisible();
});

test.describe('with the server time in the future', () => {
  test.use({ now: '2099-01-04T09:00:00Z' });

  test('the invitation mail arrives at once and the guest sees a pending invitation', async ({
    page,
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const veraEmail = inviteeEmail();
    await inviteMembers(anna, acme, [veraEmail]);

    // The mail queue works in real time, so the mail does not wait for 2099.
    const { link } = await waitForInvitation(veraEmail, 'Анна', 'Acme');

    // Proves that the backend took the time of the test: the invitation lives 7 days from it.
    const sent = await anna.api.get(
      `http://localhost:5000/api/organizations/${acme.id}/invitations`,
    );
    expect(await sent.json()).toMatchObject([{ expiresAt: '2099-01-11T09:00:00.000Z' }]);

    await page.goto(link);
    await expect(page.getByRole('heading', { name: 'Анна приглашает вас в Acme' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Зарегистрироваться' })).toBeVisible();
  });
});
