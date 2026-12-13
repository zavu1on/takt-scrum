import { expect, test } from '../fixtures';
import { solidPng } from '../support/png';

test('user uploads a cropped photo that is served from storage, then removes it', async ({
  signedInPage: { page },
}) => {
  const header = page.getByRole('banner');
  await page.goto('/me/profile');
  await expect(header.getByRole('img', { name: 'Анна' })).toHaveText('А');

  await page.getByTestId('avatar-file-input').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: solidPng(),
  });
  const dialog = page.getByRole('dialog', { name: 'Новое фото' });
  await expect(dialog).toBeVisible();
  // The crop area is known only after the image is decoded, so saving waits for the zoom slider to be usable.
  await expect(dialog.locator('img')).toBeVisible();

  const avatarResponse = page.waitForResponse((response) =>
    response.url().includes('/api/avatars/'),
  );
  await dialog.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page.getByText('Фото обновлено')).toBeVisible();
  await expect(dialog).toBeHidden();
  expect((await avatarResponse).status()).toBe(200);
  await expect(header.locator('img[src*="/api/avatars/"]')).toBeVisible();
  await expect(page.getByRole('main').locator('img[src*="/api/avatars/"]')).toBeVisible();

  await page.getByRole('button', { name: 'Удалить фото' }).click();
  await page
    .getByRole('alertdialog', { name: 'Удалить фото?' })
    .getByRole('button', { name: 'Удалить' })
    .click();

  await expect(page.getByText('Фото удалено')).toBeVisible();
  await expect(header.getByRole('img', { name: 'Анна' })).toHaveText('А');
  await expect(page.getByRole('main').getByRole('img', { name: 'Анна' })).toHaveText('А');
  await expect(page.locator('img[src*="/api/avatars/"]')).toHaveCount(0);
});
