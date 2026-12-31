import { expect, test } from '../fixtures';

test('unknown route renders the 404 page', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
});

test('selected theme survives a reload', async ({ signedInPage: { page } }) => {
  await page.goto('/onboarding');
  await page.getByRole('button', { name: 'Анна' }).click();
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/me') && response.request().method() === 'PATCH',
  );
  await page.getByRole('menuitemradio', { name: 'Тёмная тема' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Анна' }).click();
  await expect(page.getByRole('menuitemradio', { name: 'Тёмная тема' })).toBeChecked();
});

test('Swagger UI renders without CSP violations', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (/content security policy|refused to/i.test(message.text())) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));

  await page.goto('http://localhost:5000/api/docs');
  await expect(page.getByRole('heading', { name: /Takt API/ })).toBeVisible();
  await expect(page.getByText('/api/health').first()).toBeVisible();
  expect(problems).toEqual([]);
});
