// These tests only read the demo, which `seed.setup.ts` has loaded. They use the real time and
// check no dates, so they pass on any day of the week.
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { OLEG } from './account';

const HOME = '/o/takt-demo';

test.beforeEach(async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(OLEG.email);
  await page.getByLabel('Пароль', { exact: true }).fill(OLEG.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
});

test('the home of Takt Demo has a card with the Pulse zone of each active sprint', async ({
  page,
}) => {
  await expect(page).toHaveURL(HOME);
  await expect(page.getByRole('heading', { level: 1, name: 'Takt Demo' })).toBeVisible();

  const cards = page.getByRole('region', { name: 'Активные спринты' }).getByRole('listitem');
  await expect(cards).toHaveCount(3);
  for (const [sprint, zone] of [
    ['SHOP: оплата и доставка', 'Ровный ритм'],
    ['MOB: заказы и уведомления', 'Сбивка'],
    ['WEB: новогодняя акция', 'Сбивка'],
  ] as const) {
    const card = cards.filter({ has: page.getByRole('heading', { name: sprint }) });
    await expect(card.getByText(new RegExp(`^Пульс: \\d+ из 100 · ${zone}$`))).toBeVisible();
  }
});

/** Opens the tab «Спринт» of a project and returns the section of the Pulse. */
async function openActiveSprint(page: Page, projectKey: string, sprint: string): Promise<Locator> {
  await page.goto(`${HOME}/p/${projectKey}/sprints/active`);
  await expect(page.getByRole('heading', { level: 2, name: sprint })).toBeVisible();
  return page.getByRole('region', { name: 'Пульс спринта' });
}

test('the SHOP sprint keeps a steady rhythm without reasons', async ({ page }) => {
  const pulse = await openActiveSprint(page, 'SHOP', 'SHOP: оплата и доставка');

  await expect(pulse.getByText('Ровный ритм', { exact: true })).toBeVisible();
  await expect(pulse.getByText('Заметных причин снижения нет')).toBeVisible();
  await expect(pulse.getByRole('list', { name: 'Причины снижения' })).toBeHidden();
});

test('the MOB sprint skips mostly because of blockers, and the team digest is there', async ({
  page,
}) => {
  const pulse = await openActiveSprint(page, 'MOB', 'MOB: заказы и уведомления');

  await expect(pulse.getByText('Сбивка', { exact: true })).toBeVisible();
  // The nested items of the issues come after the first reason, so `first` is the first reason.
  const first = pulse.getByRole('list', { name: 'Причины снижения' }).getByRole('listitem').first();
  await expect(first.getByRole('paragraph').first()).toHaveText('Блокеры и застой');
  for (const title of ['Push-уведомления о статусе заказа', 'Оплата по СБП из приложения']) {
    const issue = first.getByRole('listitem').filter({ hasText: title });
    await expect(issue.getByRole('link', { name: title })).toBeVisible();
    await expect(issue.getByText('Заблокирована', { exact: true })).toBeVisible();
  }

  // Today's part of the digest depends on the day of the week, the trend does not.
  const digest = page.getByRole('region', { name: 'Дайджест команды' });
  await expect(digest.getByRole('list', { name: 'Уверенность по дням' })).toBeVisible();
});

test('the WEB sprint skips mostly because of the added scope', async ({ page }) => {
  const pulse = await openActiveSprint(page, 'WEB', 'WEB: новогодняя акция');

  await expect(pulse.getByText('Сбивка', { exact: true })).toBeVisible();
  const first = pulse.getByRole('list', { name: 'Причины снижения' }).getByRole('listitem').first();
  await expect(first.getByRole('paragraph').first()).toHaveText('Стабильность скоупа');
  await expect(first.getByText(/^После старта добавлено 15 SP \(\d+% коммита\)/)).toBeVisible();
});

/** Opens the reports of SHOP, which hold the three completed sprints, on the given tab. */
async function openShopReports(page: Page, tab: 'Burndown' | 'Velocity' | 'Спринты') {
  await page.goto(`${HOME}/p/SHOP/reports`);
  const tabs = page.getByRole('navigation', { name: 'Виды отчётов' });
  await tabs.getByRole('link', { name: tab, exact: true }).click();
}

/** The completed sprints of SHOP from the first one. */
const COMPLETED = [
  { name: 'SHOP: каталог', committed: '31', completed: '28' },
  { name: 'SHOP: корзина и оформление', committed: '31', completed: '36' },
  { name: 'SHOP: оплата заказов', committed: '34', completed: '26' },
];

test('the burndown of a completed SHOP sprint moves day by day', async ({ page }) => {
  await openShopReports(page, 'Burndown');
  await page.getByRole('combobox', { name: 'Спринт' }).click();
  await page.getByRole('option', { name: 'SHOP: каталог' }).click();
  await expect(page.getByRole('img', { name: /^Burndown «SHOP: каталог»/ })).toBeVisible();

  await page.getByRole('button', { name: 'Показать по дням' }).click();
  const table = page.getByRole('table', { name: 'Burndown по дням' });
  await expect(table).toBeVisible();
  // Pins what the last cell of a row is.
  await expect(table.getByRole('columnheader')).toHaveText(['День', 'Идеал', 'Остаток']);
  // Only the day rows have a row header, so the header row is not one of them.
  const days = table.getByRole('row').filter({ has: page.getByRole('rowheader') });
  await expect
    .poll(async () => {
      const remaining = await Promise.all(
        (await days.all()).map((day) => day.getByRole('cell').last().textContent()),
      );
      // A day without data shows a text, which is not a value.
      return new Set(remaining.filter((text) => /^\d+(\.\d+)?$/.test(text ?? ''))).size;
    })
    .toBeGreaterThanOrEqual(4);
});

test('velocity and the history of SHOP show the three completed sprints', async ({ page }) => {
  await openShopReports(page, 'Velocity');
  const rows = page.getByRole('table', { name: 'Velocity по спринтам' }).getByRole('row');
  // The first row is the header.
  await expect(rows).toHaveCount(COMPLETED.length + 1);
  for (const [index, { name, committed, completed }] of COMPLETED.entries()) {
    await expect(rows.nth(index + 1).getByRole('cell')).toHaveText([
      String(index + 1),
      name,
      committed,
      completed,
    ]);
  }

  await openShopReports(page, 'Спринты');
  const items = page.getByRole('list', { name: 'История спринтов' }).getByRole('listitem');
  await expect(items).toHaveCount(COMPLETED.length);
  // The history starts with the last completed sprint.
  for (const [index, { name, committed, completed }] of COMPLETED.toReversed().entries()) {
    await expect(items.nth(index).getByRole('link', { name })).toBeVisible();
    await expect(items.nth(index)).toContainText(
      `Коммит: ${committed} SP · Выполнено: ${completed} SP`,
    );
  }
});

for (const { name } of COMPLETED) {
  test(`the retro of «${name}» has the Sprint Replay and cards in every column`, async ({
    page,
  }) => {
    await openShopReports(page, 'Спринты');
    await page.getByRole('link', { name, exact: true }).click();
    await page.getByRole('link', { name: 'Открыть ретро' }).click();
    await expect(page.getByRole('heading', { level: 2, name: `Ретро: ${name}` })).toBeVisible();

    const replay = page.getByRole('region', { name: 'Sprint Replay' });
    await expect(
      replay.getByRole('img', { name: /^Кардиограмма: .* на финише \d+/ }),
    ).toBeVisible();
    await replay.getByRole('button', { name: 'Показать по дням' }).click();
    // The only cells with a bare number are the scores: one for each of the ten working days.
    const scores = replay.getByRole('table', { name: 'Индекс по дням' }).getByRole('cell', {
      name: /^\d+$/,
    });
    await expect(scores).toHaveCount(10);

    const trend = replay.getByRole('list', { name: 'Уверенность по дням' }).getByRole('listitem');
    await expect(trend.filter({ hasNotText: 'Нет чек-инов' })).toHaveCount(10);

    const blocked = replay.getByRole('region', { name: 'Блокировки' }).getByRole('listitem');
    await expect(blocked.first()).toContainText(/SHOP-\d+.+\d+ дн\./);

    for (const column of ['Что было хорошо', 'Что мешало', 'Что попробуем']) {
      const cards = page.getByRole('region', { name: column }).getByRole('listitem');
      await expect(cards.first()).toBeVisible();
    }
  });
}
