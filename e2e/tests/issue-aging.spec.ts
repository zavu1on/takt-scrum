import type { Page } from '@playwright/test';
import { expect, test as base, type Account } from '../fixtures';
import { joinOrganization } from '../support/organization-members';
import {
  cardIn,
  createSprint,
  dragCard,
  moveIssue,
  projectUrl,
  startSprint,
} from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// Tuesday, 10:00 in Moscow.
const TUESDAY = '2049-02-23T07:00:00Z';
// The history of an issue never goes back in time, so the data is prepared before the days under test.
const SETUP = '2049-02-15T07:00:00Z';
const SPRINT_DATES = { startDate: '2049-02-15', endDate: '2049-02-28' };
// The working days without a status change on Tuesday the 23rd: 5, 4, 3 and 2.
const IN_WORK_SINCE = [
  ['TKT-3', 'in_progress', '2049-02-16T09:00:00Z'],
  ['TKT-2', 'review', '2049-02-17T09:00:00Z'],
  ['TKT-1', 'in_progress', '2049-02-18T09:00:00Z'],
  ['TKT-4', 'in_progress', '2049-02-19T09:00:00Z'],
] as const;
// Monday: the block is much younger than the aging of TKT-3.
const BLOCKED_AT = '2049-02-22T09:00:00Z';
const TITLES = ['Форма входа', 'Описать API', 'Настроить CI', 'Падает экспорт'];

interface AgingBoard {
  anna: Account;
  /** A member of the organization outside the project, so a Viewer of it. */
  gleb: Account;
  boardPath: string;
  sprintPath: string;
}

/** «Спринт 1» of TKT with four issues in work that have stood for a different time. */
const test = base.extend<{ agingBoard: AgingBoard }>({
  agingBoard: async (
    {
      playwright,
      createAccount,
      verifyEmail,
      createOrganization,
      inviteMembers,
      createProject,
      createIssue,
    },
    use,
  ) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const timezone = await anna.api.patch(`${BACKEND_URL}/api/organizations/${acme.id}`, {
      headers: { Origin: APP_ORIGIN },
      data: { timezone: 'Europe/Moscow' },
    });
    expect(timezone.ok(), 'timezone was not set').toBe(true);
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const gleb = await createAccount('Глеб');
    await verifyEmail(gleb);
    await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

    const setup: Account = {
      ...anna,
      api: await playwright.request.newContext({
        storageState: await anna.api.storageState(),
        extraHTTPHeaders: { 'X-Takt-Now': SETUP },
      }),
    };
    const issueIds: string[] = [];
    for (const title of TITLES) {
      issueIds.push((await createIssue(setup, acme, takt, { type: 'task', title })).id);
    }
    const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
    for (const [index, id] of issueIds.entries()) {
      await moveIssue(setup, acme, takt, id, sprintId, issueIds[index - 1] ?? null);
    }
    await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
    await setup.api.dispose();

    const issuesUrl = `${projectUrl(acme, takt)}/issues`;
    for (const [key, status, at] of IN_WORK_SINCE) {
      const changed = await anna.api.patch(`${issuesUrl}/${key}`, {
        headers: { Origin: APP_ORIGIN, 'X-Takt-Now': at },
        data: { status },
      });
      expect(changed.status(), 'status was not changed').toBe(200);
    }
    const blocked = await anna.api.put(`${issuesUrl}/TKT-3/blocker`, {
      headers: { Origin: APP_ORIGIN, 'X-Takt-Now': BLOCKED_AT },
      data: { reason: 'Ждём API', blockingIssueId: null },
    });
    expect(blocked.ok(), 'issue was not blocked').toBe(true);

    await use({
      anna,
      gleb,
      boardPath: `/o/${acme.slug}/p/TKT/board`,
      sprintPath: `/o/${acme.slug}/p/TKT/sprints/1`,
    });
  },
});

test.use({ now: TUESDAY });

const column = (page: Page, name: string) =>
  page.getByRole('region', { name: new RegExp(`^${name}`) });

/** The «Блокеры и застой» reason on the open sprint page. */
const flowReason = (page: Page) =>
  page
    .getByRole('region', { name: 'Пульс спринта' })
    .getByRole('list', { name: 'Причины снижения' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('paragraph').getByText('Блокеры и застой') });

/** The row of one issue inside the reason, with its state. */
const namedIssue = (page: Page, name: string) =>
  flowReason(page)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name }) });

/** Checks the aging and blocked marks of the four cards on the open board. */
async function expectMarks(page: Page) {
  const card1 = cardIn(column(page, 'In Progress'), 'TKT-1');
  const card2 = cardIn(column(page, 'Review'), 'TKT-2');
  const card3 = cardIn(column(page, 'In Progress'), 'TKT-3');
  const card4 = cardIn(column(page, 'In Progress'), 'TKT-4');
  const marks = [
    { card: card1, days: 3, icon: 'svg.lucide-hourglass' },
    { card: card2, days: 4, icon: 'svg.lucide-clock-alert' },
    { card: card3, days: 5, icon: 'svg.lucide-octagon-alert' },
  ];
  const fills: string[] = [];
  for (const { card, days, icon } of marks) {
    const mark = card.getByText(`Застой ${days} дн.`, { exact: true });
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute('title', `Рабочих дней без смены статуса: ${days}`);
    await expect(mark.locator(icon)).toBeVisible();
    await expect(card).toHaveAccessibleName(new RegExp(`Застой ${days} дн\\.`));
    fills.push(await mark.evaluate((element) => getComputedStyle(element).backgroundColor));
  }
  expect(new Set(fills).size, `fills of the levels: ${fills.join('; ')}`).toBe(3);

  await expect(card3.getByText('Заблокировано', { exact: true })).toHaveAttribute(
    'title',
    'Ждём API',
  );
  // The blocked mark stands before the aging mark.
  await expect(card3).toContainText(/Заблокировано\s*Застой 5 дн\./);
  for (const card of [card1, card2]) {
    await expect(card.getByText('Заблокировано')).toHaveCount(0);
  }
  await expect(card4).toBeVisible();
  await expect(card4.getByText(/Застой/)).toHaveCount(0);
}

test('Anna and Viewer Gleb see the aging marks of the issues that the Pulse names', async ({
  agingBoard: { anna, gleb, boardPath, sprintPath },
}) => {
  const page = await anna.openPage();
  await page.goto(boardPath);
  await expectMarks(page);

  const glebPage = await gleb.openPage();
  await glebPage.goto(boardPath);
  await expectMarks(glebPage);

  await page.goto(sprintPath);
  // Three links, so TKT-4 is not named.
  await expect(flowReason(page).getByRole('link')).toHaveCount(3);
  await expect(namedIssue(page, 'TKT-1 Форма входа')).toContainText('Без движения');
  await expect(namedIssue(page, 'TKT-2 Описать API')).toContainText('Без движения');
  await expect(namedIssue(page, 'TKT-3 Настроить CI')).toContainText('Заблокирована');
});

test('Anna moves a stuck issue to Review, and its aging mark is gone', async ({
  agingBoard: { anna, boardPath, sprintPath },
}) => {
  const page = await anna.openPage();
  await page.goto(boardPath);
  const inProgress = column(page, 'In Progress');
  const review = column(page, 'Review');
  const card = cardIn(inProgress, 'TKT-1');
  await expect(card.getByText('Застой 3 дн.', { exact: true })).toBeVisible();

  const moved = page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      response.url().includes('/issues/TKT-1/board-status'),
  );
  await dragCard(page, card, review);
  expect((await moved).status()).toBe(204);
  const movedCard = cardIn(review, 'TKT-1');
  await expect(movedCard).toBeVisible();
  await expect(movedCard.getByText(/Застой/)).toHaveCount(0);

  await page.reload();
  await expect(movedCard).toBeVisible();
  // The other marks are on the reloaded board, so it has the aging of the server.
  await expect(cardIn(review, 'TKT-2').getByText('Застой 4 дн.', { exact: true })).toBeVisible();
  await expect(movedCard.getByText(/Застой/)).toHaveCount(0);

  await page.goto(sprintPath);
  // Two links, so TKT-1 is not named any more.
  await expect(flowReason(page).getByRole('link')).toHaveCount(2);
  await expect(namedIssue(page, 'TKT-2 Описать API')).toContainText('Без движения');
  await expect(namedIssue(page, 'TKT-3 Настроить CI')).toContainText('Заблокирована');
});
