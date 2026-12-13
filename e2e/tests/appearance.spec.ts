import { expect, test } from '../fixtures';
import { solidPng } from '../support/png';

test('dark theme chosen in one browser is applied after signing in from another', async ({
  signedInPage: { page, user },
  browser,
}) => {
  await page.goto('/me/appearance');
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/me') && response.request().method() === 'PATCH',
  );
  await page.getByRole('radio', { name: 'Тёмная' }).click();
  expect((await saved).ok()).toBe(true);

  // Light system scheme makes sure dark comes from the profile, not from the browser.
  const other = await browser.newContext({
    baseURL: 'http://localhost:3000',
    locale: 'ru-RU',
    colorScheme: 'light',
  });
  const otherPage = await other.newPage();
  await otherPage.goto('/login');
  await expect(otherPage.locator('html')).not.toHaveClass(/dark/);
  await otherPage.getByLabel('Email').fill(user.email);
  await otherPage.getByLabel('Пароль', { exact: true }).fill(user.password);
  await otherPage.getByRole('button', { name: 'Войти', exact: true }).click();

  await expect(otherPage).toHaveURL('/onboarding');
  await expect(otherPage.locator('html')).toHaveClass(/dark/);
  await other.close();
});

test('dark class is on the root element before the application bundle loads', async ({
  signedInPage: { page },
}) => {
  await page.goto('/me/appearance');
  await page.getByRole('radio', { name: 'Тёмная' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('radio', { name: 'Тёмная' })).toBeChecked();

  await page.route('**/src/main.tsx*', (route) => route.abort());
  await page.reload();

  await expect(page.locator('#root')).toBeEmpty();
  await expect(page.locator('html')).toHaveClass(/dark/);
});

test('choosing English translates the section and saves the language in the profile', async ({
  signedInPage: { page },
}) => {
  await page.goto('/me/appearance');
  await expect(page.getByRole('heading', { name: 'Оформление' })).toBeVisible();

  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/me') && response.request().method() === 'PATCH',
  );
  await page.getByRole('radio', { name: 'English' }).click();

  await expect(page.getByRole('heading', { name: 'Appearance' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Dark' })).toBeVisible();
  expect(await (await saved).json()).toMatchObject({ locale: 'en' });
  const me = await page.request.get('http://localhost:5000/api/me');
  expect(await me.json()).toMatchObject({ locale: 'en' });
});

test('the dialog appears without animation when the system asks for reduced motion', async ({
  signedInPage: { page },
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/me/profile');
  await page.getByTestId('avatar-file-input').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: solidPng(),
  });

  const dialog = page.getByRole('dialog', { name: 'Новое фото' });
  await expect(dialog).toBeVisible();
  const seconds = await dialog.evaluate((el) => parseFloat(getComputedStyle(el).animationDuration));
  expect(seconds).toBeLessThan(0.001);
});

test('a guest whose browser speaks English sees the English sign-in page', async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: 'http://localhost:3000',
    locale: 'en-US',
  });
  const page = await context.newPage();

  await page.goto('/login');

  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await context.close();
});
