import { randomUUID } from 'node:crypto';
import { expect, test } from '../fixtures';
import { extractLink, waitForMail } from '../support/mailpit';

test('user changes a confirmed email through links to the old and the new address', async ({
  signedInPage: { page, user },
}) => {
  const newEmail = `new-${randomUUID()}@example.com`;

  // Precondition: confirm the current email through the mailed link.
  const verification = await waitForMail(user.email, 'Подтвердите email в Takt');
  await page.goto(extractLink(verification));
  await expect(page).toHaveURL(/\/onboarding/);

  await page.goto('/onboarding');
  await expect(page.getByText('Вы вошли как Анна')).toBeVisible();
  await expect(page.getByText('Email не подтверждён')).toHaveCount(0);
  const security = page.getByRole('region', { name: 'Безопасность' });
  await security.getByLabel('Новый email').fill(newEmail);
  await security.getByRole('button', { name: 'Сменить email' }).click();
  await expect(page.getByText('Проверьте почту, чтобы подтвердить смену email')).toBeVisible();

  const toOld = await waitForMail(user.email, 'Подтвердите смену email в Takt');
  await page.goto(extractLink(toOld));

  const toNew = await waitForMail(newEmail, 'Подтвердите email в Takt');
  await page.goto(extractLink(toNew));

  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(newEmail);
  await page.getByLabel('Пароль', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Войти' }).click();

  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByText('Вы вошли как Анна')).toBeVisible();
  await expect(page.getByText('Email не подтверждён')).toHaveCount(0);
});
