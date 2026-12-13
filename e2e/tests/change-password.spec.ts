import { expect, test } from '../fixtures';

test('user sees the wrong current password error, then changes the password', async ({
  signedInPage: { page, user },
}) => {
  await page.goto('/me/security');
  const passwordRow = page.getByRole('group', { name: 'Пароль' });
  await passwordRow.getByRole('button', { name: 'Изменить' }).click();

  await passwordRow.getByLabel('Текущий пароль').fill('wrong-current-password');
  await passwordRow.getByLabel('Новый пароль').fill('new-horse-battery');
  await passwordRow.getByRole('button', { name: 'Сменить пароль' }).click();
  await expect(passwordRow.getByText('Неверный текущий пароль')).toBeVisible();

  await passwordRow.getByLabel('Текущий пароль').fill(user.password);
  await passwordRow.getByRole('button', { name: 'Сменить пароль' }).click();

  await expect(page.getByText('Пароль изменён')).toBeVisible();
  await expect(passwordRow.getByRole('button', { name: 'Изменить' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
});
