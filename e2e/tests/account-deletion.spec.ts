import { expect, test } from '../fixtures';

test('user with a password deletes the account and cannot sign in again', async ({
  signedInPage: { page, user },
}) => {
  await page.goto('/me/account');
  await page.getByRole('button', { name: 'Удалить аккаунт' }).click();

  const dialog = page.getByRole('alertdialog');
  const confirm = dialog.getByRole('button', { name: 'Удалить аккаунт' });
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel('Пароль', { exact: true }).fill(user.password);
  await confirm.click();

  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText('Аккаунт удалён')).toBeVisible();

  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Пароль', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(page.getByText('Неверный email или пароль')).toBeVisible();
  const cookies = await page.context().cookies();
  expect(cookies.filter((cookie) => cookie.name.includes('session_token'))).toHaveLength(0);
});
