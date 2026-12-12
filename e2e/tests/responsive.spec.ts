import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';

const WIDTHS = [390, 768, 1280];
const GUEST_PAGES = ['/login', '/signup', '/forgot'];
const USER_PAGES = ['/onboarding', '/me/profile', '/me/appearance', '/me/security', '/me/account'];

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of WIDTHS) {
  test(`guest pages do not scroll horizontally at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of GUEST_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });

  test(`signed-in pages do not scroll horizontally at ${width}px`, async ({
    signedInPage: { page },
  }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of USER_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });
}

test('sign-in shows the brand panel on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');

  await expect(page.getByText('Ритм вашей команды')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('sign-in hides the brand panel on a phone and fits the form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/login');

  await expect(page.getByText('Ритм вашей команды')).toBeHidden();
  const logo = page.getByRole('img', { name: 'Takt' });
  await expect(logo).toBeVisible();
  const email = page.getByLabel('Email');
  await expect(email).toBeVisible();
  const logoBox = await logo.boundingBox();
  const formBox = await page.getByRole('main').boundingBox();
  expect(logoBox!.y + logoBox!.height).toBeLessThanOrEqual(formBox!.y);
  const box = await email.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await expectNoHorizontalScroll(page);
});
