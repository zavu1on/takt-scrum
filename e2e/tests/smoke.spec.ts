import { expect, test } from '@playwright/test';

test('home page shows the brand and a healthy API status', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Takt', { exact: true })).toBeVisible();
  await expect(page.getByTestId('api-status')).toHaveText('API: ok');
});

test('unknown route renders the 404 page', async ({ page }) => {
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
});

test('selected theme survives a reload', async ({ page }) => {
  await page.goto('/');
  // Cycle order is system -> light -> dark, so two clicks from the default reach dark.
  await page.getByRole('button', { name: /Переключить/ }).click();
  await page.getByRole('button', { name: /Переключить/ }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  expect(await page.evaluate(() => localStorage.getItem('takt-theme'))).toBe('dark');

  await page.reload();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.getByRole('button', { name: 'Тёмная тема. Переключить' })).toBeVisible();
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
