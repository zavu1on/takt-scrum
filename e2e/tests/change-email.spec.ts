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
  // Sign-up through the API sends no callback address, so the link ends on the default page.
  await expect(page).toHaveURL(/\/onboarding/);

  await page.goto('/me/security');
  await expect(page.getByText('Email не подтверждён')).toHaveCount(0);
  const emailRow = page.getByRole('group', { name: 'Email' });
  await emailRow.getByRole('button', { name: 'Изменить' }).click();
  // While the row expands, its submit button moves, and a click can miss it. The first and the last
  // element are both fully visible only when the row has its full height.
  await expect(emailRow.getByText('Новый email')).toBeInViewport({ ratio: 1 });
  await expect(emailRow.getByRole('button', { name: 'Отправить ссылку' })).toBeInViewport({
    ratio: 1,
  });
  await emailRow.getByLabel('Новый email').fill(newEmail);
  await emailRow.getByRole('button', { name: 'Отправить ссылку' }).click();
  await expect(page.getByText('Проверьте почту, чтобы подтвердить смену email')).toBeVisible();

  const toOld = await waitForMail(user.email, 'Подтвердите смену email в Takt');
  await page.goto(extractLink(toOld));

  const toNew = await waitForMail(newEmail, 'Подтвердите email в Takt');
  await page.goto(extractLink(toNew));

  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('Email').fill(newEmail);
  await page.getByLabel('Пароль', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();
  await expect(page.getByText('Email не подтверждён')).toHaveCount(0);
});
