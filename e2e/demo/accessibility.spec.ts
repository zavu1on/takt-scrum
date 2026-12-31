// Only reads the demo, like the other tests of this folder.
import type { BrowserContextOptions, Page } from '@playwright/test';
import { expect, test as base } from '../fixtures';
import { checkScreen, useVariant, VARIANTS, type Variant } from '../support/accessibility';
import { OLEG } from './account';

const HOME = '/o/takt-demo';
const SHOP = `${HOME}/p/SHOP`;

type StorageState = BrowserContextOptions['storageState'];

// One sign-in for a worker: the form itself is checked by `demo.spec.ts`.
const test = base.extend<object, { olegState: StorageState }>({
  olegState: [
    async ({ browser }, use) => {
      const context = await browser.newContext({
        baseURL: 'http://localhost:3000',
        locale: 'ru-RU',
      });
      const page = await context.newPage();
      await page.goto('/login');
      await page.getByLabel('Email').fill(OLEG.email);
      await page.getByLabel('Пароль', { exact: true }).fill(OLEG.password);
      await page.getByRole('button', { name: 'Войти', exact: true }).click();
      await expect(page).not.toHaveURL(/\/login/);
      const state = await context.storageState();
      await context.close();
      await use(state);
    },
    { scope: 'worker' },
  ],
  storageState: async ({ olegState }, use) => {
    await use(olegState);
  },
});

test.describe.configure({ mode: 'parallel' });

async function checkOrganizationAndProfile(page: Page, variant: Variant) {
  const check = (screen: string, path: string, ready: Parameters<typeof checkScreen>[4]) =>
    checkScreen(page, variant, screen, path, ready);
  const heading = (name: string | RegExp) => page.getByRole('heading', { name, exact: true });

  await check(
    'organization home',
    HOME,
    page.getByRole('region', { name: 'Активные спринты' }).getByRole('listitem').first(),
  );
  await check(
    'projects',
    `${HOME}/projects`,
    page.getByRole('link', { name: /Интернет-магазин/ }).last(),
  );
  await check('organization settings', `${HOME}/settings/general`, page.getByLabel('Название'));
  await check(
    'organization members',
    `${HOME}/settings/members`,
    page.getByText(OLEG.email, { exact: true }).first(),
  );
  await check(
    'organization invitations',
    `${HOME}/settings/invitations`,
    page.getByRole('heading', { level: 2, name: 'Приглашения' }),
  );
  await check('profile', '/me/profile', page.getByLabel('Имя'));
  await check('appearance', '/me/appearance', page.getByRole('radio', { name: 'Тёмная' }));
  await check('security', '/me/security', heading('Безопасность'));
  await check('account', '/me/account', page.getByRole('button', { name: 'Удалить аккаунт' }));
}

async function checkProject(page: Page, variant: Variant) {
  const check = (screen: string, path: string, ready: Parameters<typeof checkScreen>[4]) =>
    checkScreen(page, variant, screen, path, ready);
  const heading = (name: string) => page.getByRole('heading', { name, exact: true });

  await check(
    'backlog',
    `${SHOP}/backlog`,
    page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem').first(),
  );
  await check('board', `${SHOP}/board`, page.getByRole('button', { name: /SHOP-\d+/ }).first());
  await check(
    'active sprint',
    `${SHOP}/sprints/active`,
    page.getByRole('region', { name: 'Пульс спринта' }),
  );
  await check('completed sprint', `${SHOP}/sprints/1`, heading('SHOP: каталог'));
  await check('retro', `${SHOP}/sprints/1/retro`, heading('Ретро: SHOP: каталог'));
  await check('burndown', `${SHOP}/reports`, page.getByRole('img', { name: /^Burndown/ }));
  await check(
    'velocity',
    `${SHOP}/reports/velocity`,
    page.getByRole('table', { name: 'Velocity по спринтам' }),
  );
  await check(
    'sprint history',
    `${SHOP}/sprints`,
    page.getByRole('list', { name: 'История спринтов' }),
  );
  await check('project settings', `${SHOP}/settings`, heading('Настройки проекта'));
}

for (const variant of VARIANTS) {
  test(`the organization and profile pages have no violations: ${variant.name}`, async ({
    page,
  }) => {
    await useVariant(page, variant);
    await checkOrganizationAndProfile(page, variant);
  });

  test(`the project pages have no violations: ${variant.name}`, async ({ page }) => {
    await useVariant(page, variant);
    await checkProject(page, variant);
  });
}
