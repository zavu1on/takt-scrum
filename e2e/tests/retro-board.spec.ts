import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { completedSprint, history } from '../support/history';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { addRetroCard, deleteRetroCard, RETRO_COLUMN_NAMES, retroColumn } from '../support/retro';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';
const DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

test.use({ now: '2027-01-20T09:00:00Z' });

const at = (hour: number) => `2027-01-05T${String(hour).padStart(2, '0')}:00:00Z`;

const retroBlock = (page: Page) => page.getByRole('region', { name: 'Ретро', exact: true });

const boardTitle = (page: Page) => page.getByRole('heading', { level: 2, name: 'Ретро: Спринт 1' });

const newCardField = (page: Page, column: string) =>
  retroColumn(page, column).getByRole('textbox', { name: `Новая карточка: ${column}` });

const cardsOf = (page: Page, column: string) => retroColumn(page, column).getByRole('listitem');

const cardWith = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text });

const projectTab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Разделы проекта' })
    .getByRole('link', { name, exact: true });

/** The requests that the page sends to change the retro. */
function retroWrites(page: Page) {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/retro/') && request.method() !== 'GET') {
      writes.push(request.method());
    }
  });
  return writes;
}

/**
 * Hides the page and shows it again. A headless browser never hides a page on its own, so the test
 * changes the visibility state and fires the event that the browser fires then.
 */
async function comeBackToTheWindow(page: Page) {
  for (const state of ['hidden', 'visible']) {
    await page.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibility,
      });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    }, state);
  }
}

/** Completes «Спринт 1» of a new project. */
async function completeSprint1(
  owner: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
) {
  const write = history(owner, organization, project, DATES);
  await completedSprint(write, 'Спринт 1', at, { done: [3] });
}

test.describe('retro of one member', () => {
  test('board shows the cards from the newest, marks the sprint tab and leads to the sprint', async ({
    createAccount,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    await completeSprint1(anna, acme, takt);
    await addRetroCard(anna, acme, takt, 1, 'went_wrong', 'Долгие сборки');
    await addRetroCard(anna, acme, takt, 1, 'went_wrong', 'Мало тестов');

    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);

    await expect(boardTitle(page)).toBeVisible();
    await expect(page.getByRole('heading', { level: 3 })).toHaveText([
      'Sprint Replay',
      ...RETRO_COLUMN_NAMES,
    ]);
    await expect(cardsOf(page, 'Что мешало')).toContainText(['Мало тестов', 'Долгие сборки']);
    await expect(retroColumn(page, 'Что мешало').getByText('2', { exact: true })).toBeVisible();
    for (const column of ['Что было хорошо', 'Что попробуем']) {
      await expect(retroColumn(page, column).getByText('Карточек пока нет')).toBeVisible();
    }
    await expect(cardsOf(page, 'Что мешало').first().getByText('Анна')).toBeVisible();
    await expect(projectTab(page, 'Спринт')).toHaveAttribute('aria-current', 'page');
    await expect(projectTab(page, 'Отчёты')).not.toHaveAttribute('aria-current', 'page');

    await page.getByRole('link', { name: 'Страница спринта', exact: true }).click();
    await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
    await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  });

  test('a card keeps its line breaks, and the sprint page leads back to the started retro', async ({
    createAccount,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    await completeSprint1(anna, acme, takt);
    await addRetroCard(anna, acme, takt, 1, 'went_wrong', 'Сборка:\n<b>40 минут</b>');

    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const text = cardsOf(page, 'Что мешало').getByText('Сборка:');
    await expect(text).toBeVisible();
    // A string would have its white space normalized and hide a lost line break, a RegExp does not.
    // `useInnerText` reads the rendered text, so read markup would change it too.
    await expect(text).toHaveText(/^Сборка:\n<b>40 минут<\/b>$/, { useInnerText: true });

    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    await expect(retroBlock(page).getByRole('link', { name: 'Открыть ретро' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Начать ретро' })).toHaveCount(0);
    await expect(page.getByText(/^Соберите карточки/)).toHaveCount(0);
    await retroBlock(page).getByRole('link', { name: 'Открыть ретро' }).click();
    await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    await expect(boardTitle(page)).toBeVisible();
  });

  test('a member adds cards with the keyboard, edits one and keeps another', async ({
    createAccount,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    await completeSprint1(
      anna,
      acme,
      await createProject(anna, acme, { name: 'Takt', key: 'TKT' }),
    );

    const page = await anna.openPage();
    const writes = retroWrites(page);
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);

    const wrong = newCardField(page, 'Что мешало');
    const submit = retroColumn(page, 'Что мешало').getByRole('button', { name: 'Добавить' });
    await wrong.fill('   ');
    await expect(submit).toBeDisabled();
    // A request from this key press would show up in `writes` below.
    await wrong.press('Control+Enter');

    for (const text of ['Мало тестов', 'Долгие сборки']) {
      await wrong.fill(text);
      await wrong.press('Control+Enter');
      await expect(cardsOf(page, 'Что мешало').first()).toContainText(text);
      await expect(wrong).toHaveValue('');
      await expect(wrong).toBeFocused();
    }
    const next = newCardField(page, 'Что попробуем');
    await next.fill('Кэш сборки');
    await next.press('Control+Enter');
    await expect(cardsOf(page, 'Что попробуем')).toContainText(['Кэш сборки']);
    await expect(next).toHaveValue('');
    await expect(next).toBeFocused();

    // The older card is the second one, and it stays second after the edit.
    const older = cardsOf(page, 'Что мешало').nth(1);
    await older.getByRole('button', { name: 'Изменить' }).click();
    await older.getByRole('textbox', { name: 'Текст карточки' }).fill('Сборка идёт 40 минут');
    await older.getByRole('button', { name: 'Сохранить' }).click();
    await expect(older.getByRole('textbox')).toHaveCount(0);
    await expect(cardsOf(page, 'Что мешало')).toContainText([
      'Долгие сборки',
      'Сборка идёт 40 минут',
    ]);

    await older.getByRole('button', { name: 'Изменить' }).click();
    const edit = older.getByRole('textbox', { name: 'Текст карточки' });
    await edit.fill('Не этот текст');
    await edit.press('Escape');
    await expect(older.getByRole('textbox')).toHaveCount(0);
    await expect(older.getByText('Сборка идёт 40 минут', { exact: true })).toBeVisible();

    await older.getByRole('button', { name: 'Удалить' }).click();
    const confirm = page.getByRole('alertdialog', { name: 'Удалить карточку?' });
    await confirm.getByRole('button', { name: 'Отмена' }).click();
    await expect(confirm).toBeHidden();
    await expect(cardsOf(page, 'Что мешало')).toHaveCount(2);

    await page.reload();
    await expect(cardsOf(page, 'Что мешало')).toContainText([
      'Долгие сборки',
      'Сборка идёт 40 минут',
    ]);
    await expect(cardsOf(page, 'Что попробуем')).toContainText(['Кэш сборки']);
    // Three new cards and one saved edit: no request for the empty field, `Esc` or the refusal.
    expect(writes).toEqual(['POST', 'POST', 'POST', 'PATCH']);
  });
});

test.describe('retro of several members', () => {
  test('lead deletes the card of a member, who has no actions on the card of the lead', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
    addProjectMember,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const vera = await createAccount('Вера');
    await verifyEmail(vera);
    await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, vera),
      role: 'member',
    });
    await completeSprint1(anna, acme, takt);
    await addRetroCard(anna, acme, takt, 1, 'went_wrong', 'Мало тестов');
    await addRetroCard(vera, acme, takt, 1, 'went_wrong', 'Долгие сборки');

    const veraPage = await vera.openPage();
    await veraPage.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const own = cardWith(veraPage, 'Долгие сборки');
    await expect(own.getByRole('button', { name: 'Изменить' })).toBeVisible();
    await expect(own.getByRole('button', { name: 'Удалить' })).toBeVisible();
    await expect(cardWith(veraPage, 'Мало тестов')).toBeVisible();
    await expect(cardWith(veraPage, 'Мало тестов').getByRole('button')).toHaveCount(0);

    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const column = retroColumn(page, 'Что мешало');
    await expect(column.getByText('2', { exact: true })).toBeVisible();
    const card = cardWith(page, 'Долгие сборки');
    await expect(card.getByRole('button', { name: 'Удалить' })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Изменить' })).toHaveCount(0);
    await card.getByRole('button', { name: 'Удалить' }).click();
    await page
      .getByRole('alertdialog', { name: 'Удалить карточку?' })
      .getByRole('button', { name: 'Удалить' })
      .click();
    await expect(card).toHaveCount(0);
    await expect(column.getByText('1', { exact: true })).toBeVisible();
    await expect(cardsOf(page, 'Что мешало')).toContainText(['Мало тестов']);
  });

  test('a card deleted during its edit keeps the typed text and explains the failed save', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
    addProjectMember,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const vera = await createAccount('Вера');
    await verifyEmail(vera);
    await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, vera),
      role: 'member',
    });
    await completeSprint1(anna, acme, takt);
    const cardId = await addRetroCard(vera, acme, takt, 1, 'went_wrong', 'Долгие сборки');

    const page = await vera.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const card = cardsOf(page, 'Что мешало');
    await card.getByRole('button', { name: 'Изменить' }).click();
    const edit = card.getByRole('textbox', { name: 'Текст карточки' });
    await edit.fill('Сборка идёт 40 минут');

    await deleteRetroCard(anna, acme, takt, 1, cardId);
    await card.getByRole('button', { name: 'Сохранить' }).click();
    await expect(card.getByRole('alert')).toHaveText(
      'Карточку удалили, поэтому изменения не сохранены',
    );
    await expect(edit).toHaveValue('Сборка идёт 40 минут');

    await card.getByRole('button', { name: 'Отмена' }).click();
    await expect(card).toHaveCount(0);
    await expect(retroColumn(page, 'Что мешало').getByText('Карточек пока нет')).toBeVisible();
  });

  test('the card of another member appears on the return to the window', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
    addProjectMember,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const vera = await createAccount('Вера');
    await verifyEmail(vera);
    await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, vera),
      role: 'member',
    });
    await completeSprint1(anna, acme, takt);

    const page = await anna.openPage();
    // Without the stream of the changes the return to the window is the only way to see the card.
    await page.route('**/projects/TKT/updates', (route) => route.abort());
    const blocked = page.waitForEvent('requestfailed', (request) =>
      request.url().endsWith('/updates'),
    );
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    await blocked;
    const draft = newCardField(page, 'Что попробуем');
    await draft.fill('Кэш сборки');

    const veraPage = await vera.openPage();
    await veraPage.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const field = newCardField(veraPage, 'Что мешало');
    await field.fill('Долгие сборки');
    await field.press('Control+Enter');
    await expect(cardsOf(veraPage, 'Что мешало')).toContainText(['Долгие сборки']);
    await expect(cardsOf(page, 'Что мешало')).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);

    await comeBackToTheWindow(page);

    await expect(cardsOf(page, 'Что мешало')).toContainText(['Долгие сборки']);
    await expect(draft).toHaveValue('Кэш сборки');
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('the card of a member who left the organization is marked', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
    addProjectMember,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const vera = await createAccount('Вера');
    await verifyEmail(vera);
    await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, vera),
      role: 'member',
    });
    await completeSprint1(anna, acme, takt);
    await addRetroCard(vera, acme, takt, 1, 'went_wrong', 'Долгие сборки');
    const left = await vera.api.post(`${BACKEND_URL}/api/organizations/${acme.id}/leave`, {
      headers: { Origin: APP_ORIGIN },
    });
    expect(left.status(), 'member did not leave').toBe(204);

    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const card = cardWith(page, 'Долгие сборки');
    await expect(card.getByText('Вера', { exact: true })).toBeVisible();
    await expect(card.getByText('бывший участник', { exact: true })).toBeVisible();
  });

  test('viewer opens the retro from the sprint page and only reads it', async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const gleb = await createAccount('Глеб');
    await verifyEmail(gleb);
    await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
    await completeSprint1(anna, acme, takt);

    const page = await gleb.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    const open = retroBlock(page).getByRole('link', { name: 'Открыть ретро' });
    await expect(open).toBeVisible();
    await expect(page.getByRole('link', { name: 'Начать ретро' })).toHaveCount(0);
    await open.click();
    await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    await expect(boardTitle(page)).toBeVisible();
    await expect(page.getByText('Карточек пока нет')).toHaveCount(3);
    await expect(page.getByRole('link', { name: 'Начать ретро' })).toHaveCount(0);

    await addRetroCard(anna, acme, takt, 1, 'went_wrong', 'Долгие сборки');
    await page.reload();
    await expect(cardsOf(page, 'Что мешало')).toContainText(['Долгие сборки']);
    for (const column of RETRO_COLUMN_NAMES) {
      await expect(retroColumn(page, column).getByRole('textbox')).toHaveCount(0);
      await expect(retroColumn(page, column).getByRole('button')).toHaveCount(0);
    }
  });
});

test.describe('retro that is not available', () => {
  test('the retro of an active sprint and of an unknown sprint explain themselves', async ({
    createAccount,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const write = history(anna, acme, takt, DATES);
    await completedSprint(write, 'Спринт 1', at, { done: [3] });
    const issue = await write.createIssue(at(14), 'Вторая');
    const sprintId = await write.createSprint(at(14), 'Спринт 2');
    // A sprint without issues cannot be started.
    await write.move(at(14), issue, sprintId);
    await write.start(at(15), sprintId);

    const page = await anna.openPage();
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/2/retro`);
    await expect(page.getByText('Ретро откроется после завершения спринта')).toBeVisible();
    await page.getByRole('link', { name: 'Страница спринта', exact: true }).click();
    await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/2`);
    await expect(page.getByRole('heading', { level: 2, name: 'Спринт 2' })).toBeVisible();

    for (const number of ['99', 'abc']) {
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/${number}/retro`);
      await expect(page.getByRole('heading', { name: 'Спринт не найден' })).toBeVisible();
      await expect(page.getByRole('link', { name: 'К бэклогу' })).toBeVisible();
    }
  });
});
