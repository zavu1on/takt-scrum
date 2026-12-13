import { expect, test } from '../fixtures';

test('user renames themselves in the profile and sees the new name in the menu after a reload', async ({
  signedInPage: { page },
}) => {
  await page.goto('/me/profile');
  await page.getByLabel('Имя').fill('Анна Ковалёва');
  await expect(page.getByText('Есть несохранённые изменения')).toBeVisible();

  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page.getByText('Профиль сохранён')).toBeVisible();
  // The bar stays in the DOM and slides out of the screen.
  await expect(page.getByText('Есть несохранённые изменения')).not.toBeInViewport();
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Анна Ковалёва' }),
  ).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('banner').getByRole('button', { name: 'Анна Ковалёва' }),
  ).toBeVisible();
  await expect(page.getByLabel('Имя')).toHaveValue('Анна Ковалёва');
});
