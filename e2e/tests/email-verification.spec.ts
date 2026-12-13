import { randomUUID } from 'node:crypto';
import { expect, test, TEST_PASSWORD } from '../fixtures';
import { extractLink, waitForMail } from '../support/mailpit';

test('guest signs up, follows the link from the mail and sees the email confirmed', async ({
  page,
}) => {
  const email = `user-${randomUUID()}@example.com`;

  await page.goto('/signup');
  await page.getByLabel('Имя').fill('Анна');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Зарегистрироваться', exact: true }).click();

  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByText('Email не подтверждён')).toBeVisible();

  const mail = await waitForMail(email, 'Подтвердите email в Takt');
  // The same page keeps the session of the signed-up user.
  await page.goto(extractLink(mail));

  await expect(page).toHaveURL('/me/profile');
  await expect(page.getByText('Email подтверждён')).toBeVisible();

  await page.goto('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();
  await expect(page.getByText('Email не подтверждён')).toHaveCount(0);
});
