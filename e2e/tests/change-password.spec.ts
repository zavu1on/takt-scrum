import { expect, test } from '../fixtures';

test('user sees the wrong current password error, then changes the password', async ({
  signedInPage: { page, user },
}) => {
  await page.goto('/me/security');
  const passwordRow = page.getByRole('group', { name: 'Пароль' });
  await passwordRow.getByRole('button', { name: 'Изменить' }).click();
  // While the row expands, its submit button moves, and a click can miss it. The first and the last
  // element are both fully visible only when the row has its full height.
  await expect(passwordRow.getByText('Текущий пароль')).toBeInViewport({ ratio: 1 });
  await expect(passwordRow.getByRole('button', { name: 'Сменить пароль' })).toBeInViewport({
    ratio: 1,
  });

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
