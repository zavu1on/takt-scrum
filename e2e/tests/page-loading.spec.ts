// The code of a page is loaded when the page is opened for the first time.
import type { Page } from '@playwright/test';
import { expect, test as base } from '../fixtures';

// The backlog code of the dev server (source modules) and of the build (a hashed chunk).
const BACKLOG_CODE = /\/(src\/pages\/project-backlog\/|assets\/project-backlog-[\w-]+\.js)/;

interface Home {
  page: Page;
  /** The address of the backlog of the project. */
  backlogPath: string;
  /** Follows the link to the backlog in the sidebar. */
  openBacklog: () => Promise<void>;
}

/** Anna is on the home of her organization, and the document is marked to notice a reload. */
const test = base.extend<{ home: Home }>({
  home: async ({ createAccount, createOrganization, createProject }, use) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Acme' })).toBeVisible();
    await page.evaluate(() => Object.assign(window, { sameDocument: true }));
    await use({
      page,
      backlogPath: `/o/${acme.slug}/p/TKT/backlog`,
      openBacklog: () =>
        page.getByRole('region', { name: 'Проекты' }).getByRole('link', { name: /TKT/ }).click(),
    });
  },
});

const isSameDocument = (page: Page) => page.evaluate(() => 'sameDocument' in window);
const backlogHeading = (page: Page) => page.getByRole('heading', { level: 2, name: 'Бэклог' });
const errorHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'Не удалось загрузить страницу' });
const reloadButton = (page: Page) => page.getByRole('button', { name: 'Обновить страницу' });

test('the first visit of the backlog loads its code without reloading the page', async ({
  home: { page, backlogPath, openBacklog },
}) => {
  const requested: string[] = [];
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(BACKLOG_CODE, async (route) => {
    requested.push(route.request().url());
    await released;
    await route.continue();
  });

  await openBacklog();

  // The code is on the way: the previous page stays on the screen.
  await expect.poll(() => requested.length).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Acme' })).toBeVisible();
  await expect(backlogHeading(page)).toBeHidden();

  release();

  await expect(backlogHeading(page)).toBeVisible();
  await expect(page).toHaveURL(backlogPath);
  expect(await isSameDocument(page)).toBe(true);
});

/** Opens the backlog while its code cannot be loaded and returns the addresses that failed. */
async function openBrokenBacklog({ page, openBacklog }: Home) {
  const aborted: string[] = [];
  await page.route(BACKLOG_CODE, async (route) => {
    aborted.push(route.request().url());
    await route.abort();
  });
  await openBacklog();
  await expect(errorHeading(page)).toBeVisible();
  return aborted;
}

test('a backlog whose code cannot be loaded is explained and can be reloaded', async ({ home }) => {
  const { page } = home;

  const aborted = await openBrokenBacklog(home);

  expect(aborted).not.toHaveLength(0);
  await expect(page.getByText('Проверьте соединение с интернетом')).toBeVisible();
  await expect(reloadButton(page)).toBeVisible();
  await expect(page.getByText(/failed to fetch|dynamically imported|error/i)).toBeHidden();
  // The app does not reload the page by itself.
  expect(await isSameDocument(page)).toBe(true);
});

test('reloading the page opens the backlog at the same address', async ({ home }) => {
  const { page, backlogPath } = home;
  await openBrokenBacklog(home);
  await page.unroute(BACKLOG_CODE);

  await reloadButton(page).click();

  await expect(backlogHeading(page)).toBeVisible();
  await expect(page).toHaveURL(backlogPath);
  expect(await isSameDocument(page)).toBe(false);
});
