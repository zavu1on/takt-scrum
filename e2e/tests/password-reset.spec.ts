import { expect, test } from '../fixtures';
import { extractLink, waitForMail } from '../support/mailpit';

test('user resets the password by the mailed link and signs in with the new one', async ({
  page,
  createUser,
}) => {
  const user = await createUser('Анна');
  const newPassword = 'new-horse-battery';

  await page.goto('/login');
  await page.getByRole('link', { name: 'Забыли пароль?' }).click();
  await expect(page).toHaveURL('/forgot');
  await page.getByLabel('Email').fill(user.email);
  await page.getByRole('button', { name: 'Отправить ссылку' }).click();
  await expect(
    page.getByText(
      'Если аккаунт с таким email существует, мы отправили на него ссылку для восстановления пароля',
    ),
  ).toBeVisible();

  const mail = await waitForMail(user.email, 'Восстановление пароля в Takt');
  await page.goto(extractLink(mail));

  await expect(page).toHaveURL(/\/reset\/.+/);
  await page.getByLabel('Новый пароль').fill(newPassword);
  await page.getByRole('button', { name: 'Сохранить пароль' }).click();

  await expect(page).toHaveURL('/login?passwordReset=1');
  await expect(page.getByText('Пароль изменён. Войдите с новым паролем')).toBeVisible();

  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Пароль', { exact: true }).fill(newPassword);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByRole('heading', { name: 'Добро пожаловать, Анна!' })).toBeVisible();
});
