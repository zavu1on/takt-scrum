import { randomUUID } from 'node:crypto';
import { expect, test, TEST_PASSWORD } from '../fixtures';

test('guest signs up through the form and lands on onboarding', async ({ page }) => {
  const email = `user-${randomUUID()}@example.com`;
  const requestPromise = page.waitForRequest(
    (request) => request.url().includes('/api/auth/sign-up/email') && request.method() === 'POST',
  );

  await page.goto('/signup');
  await page.getByLabel('Имя').fill('Анна');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click();

  const body = (await requestPromise).postDataJSON();
  expect(body).toMatchObject({
    name: 'Анна',
    email,
    password: TEST_PASSWORD,
    timezone: await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
  });
  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();
});

test('guest opened onboarding is sent to sign-in and returns after signing in', async ({
  page,
  createUser,
}) => {
  const user = await createUser('Анна');

  await page.goto('/onboarding');
  await expect(page).toHaveURL('/login?redirectTo=%2Fonboarding');

  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Пароль', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();
});

test('after sign-out onboarding needs sign-in and the next user does not see the previous one', async ({
  signedInPage: { page },
  createUser,
}) => {
  const boris = await createUser('Борис');

  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();

  await page.getByRole('button', { name: 'Анна' }).click();
  await page.getByRole('menuitem', { name: 'Выйти' }).click();
  await expect(page).toHaveURL(/\/login/);

  await page.goto('/onboarding');
  await expect(page).toHaveURL('/login?redirectTo=%2Fonboarding');

  await page.getByLabel('Email').fill(boris.email);
  await page.getByLabel('Пароль', { exact: true }).fill(boris.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Борис!' })).toBeVisible();
  await expect(page.getByText('Анна')).toHaveCount(0);
});
