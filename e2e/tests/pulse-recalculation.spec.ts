import type { Page } from '@playwright/test';
import { expect, test as base, type Account } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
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

// The other Pulse specs use the sprint of 4-17 January 2049, so this one takes the next two weeks.
// Monday, 10:00 in Moscow. It is the sixth of the ten working days of the sprint.
const MONDAY = '2049-01-25T07:00:00Z';
// The history of an issue never goes back in time, so the data is prepared before the days under test.
const SETUP = '2049-01-18T07:00:00Z';
// An issue in work since Friday is not stale on Monday yet.
const FRIDAY = '2049-01-22T09:00:00Z';
const SPRINT_DATES = { startDate: '2049-01-18', endDate: '2049-01-31' };

/** An open page asks for the Pulse again this long after the previous answer. */
const POLL_MS = 20_000;
/** The NFR limit for a change of another person to reach an open page. */
const OTHERS_CHANGE_MS = 60_000;

/** The header widget of the board with the score and the zone in its accessible name. */
const boardPulse = (
  page: Page,
  score: number,
  zone: string,
  options: { includeHidden?: boolean } = {},
) =>
  page.getByRole('link', {
    name: `Пульс спринта: ${score} из 100, ${zone}`,
    exact: true,
    ...options,
  });

const pulseSection = (page: Page) => page.getByRole('region', { name: 'Пульс спринта' });

/** The paragraphs of the score and the zone of the sprint page. */
const sectionScore = (page: Page) =>
  pulseSection(page)
    .getByRole('paragraph')
    .filter({ hasText: /^(\d+ из 100|Ровный ритм|Сбивка|Аритмия)$/ })
    // The table of the days names the zone of each day.
    .and(page.locator(':not(table *)'));

interface Sprint100 {
  anna: Account;
  boris: Account;
  issuesUrl: string;
  boardPath: string;
  sprintPath: string;
}

/**
 * «Спринт 1» of TKT with Anna and Boris. TKT-1 is done and TKT-2 is in work since Friday, so the
 * score is 100 today and a blocked TKT-2 gives 76.
 */
const test = base.extend<{ sprint: Sprint100 }>({
  sprint: async (
    {
      playwright,
      createAccount,
      verifyEmail,
      createOrganization,
      inviteMembers,
      createProject,
      addProjectMember,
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
    const boris = await createAccount('Борис');
    await verifyEmail(boris);
    await joinOrganization(boris, acme, (emails) => inviteMembers(anna, acme, emails));
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, boris),
      role: 'member',
    });

    const setup: Account = {
      ...anna,
      api: await playwright.request.newContext({
        storageState: await anna.api.storageState(),
        extraHTTPHeaders: { 'X-Takt-Now': SETUP },
      }),
    };
    const login = await createIssue(setup, acme, takt, {
      type: 'task',
      title: 'Форма входа',
      storyPoints: 5,
    });
    const api = await createIssue(setup, acme, takt, {
      type: 'task',
      title: 'Описать API',
      storyPoints: 5,
    });
    const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
    await moveIssue(setup, acme, takt, login.id, sprintId);
    await moveIssue(setup, acme, takt, api.id, sprintId, login.id);
    await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
    await setup.api.dispose();

    const issuesUrl = `${projectUrl(acme, takt)}/issues`;
    for (const [key, status] of [
      [login.key, 'done'],
      [api.key, 'in_progress'],
    ] as const) {
      const changed = await boris.api.patch(`${issuesUrl}/${key}`, {
        headers: { Origin: APP_ORIGIN, 'X-Takt-Now': FRIDAY },
        data: { status },
      });
      expect(changed.status(), 'status was not changed').toBe(200);
    }

    await use({
      anna,
      boris,
      issuesUrl,
      boardPath: `/o/${acme.slug}/p/TKT/board`,
      sprintPath: `/o/${acme.slug}/p/TKT/sprints/1`,
    });
  },
});

test.use({ now: MONDAY });

test('Anna sees the block of Boris on her open sprint page and board without a reload', async ({
  sprint: { anna, boris, issuesUrl, boardPath, sprintPath },
}) => {
  // The pages wait for their next poll, which does not fit into the default timeout.
  test.setTimeout(120_000);

  const sprintPage = await anna.openPage();
  await sprintPage.goto(sprintPath);
  await expect(sectionScore(sprintPage)).toHaveText(['100 из 100', 'Ровный ритм']);
  const boardPage = await anna.openPage();
  await boardPage.goto(boardPath);
  await expect(boardPulse(boardPage, 100, 'Ровный ритм')).toBeVisible();
  for (const page of [sprintPage, boardPage]) {
    // A hidden tab does not poll, so both pages must count as visible.
    expect(await page.evaluate(() => document.visibilityState)).toBe('visible');
    // A reload would drop this mark from the window.
    await page.evaluate(() => Object.assign(window, { notReloaded: true }));
  }

  const blocked = await boris.api.put(`${issuesUrl}/TKT-2/blocker`, {
    headers: { Origin: APP_ORIGIN },
    data: { reason: 'Ждём доступ', blockingIssueId: null },
  });
  expect(blocked.ok(), 'issue was not blocked').toBe(true);

  // Both waits start together, so each page has the limit from the moment of the block.
  await Promise.all([
    expect(sectionScore(sprintPage)).toHaveText(['76 из 100', 'Сбивка'], {
      timeout: OTHERS_CHANGE_MS,
    }),
    expect(boardPulse(boardPage, 76, 'Сбивка')).toBeVisible({ timeout: OTHERS_CHANGE_MS }),
  ]);
  const reasons = pulseSection(sprintPage).getByRole('list', { name: 'Причины снижения' });
  await expect(
    reasons
      .getByRole('listitem')
      .filter({ has: sprintPage.getByRole('paragraph').getByText('Блокеры и застой') })
      .getByRole('link', { name: 'TKT-2 Описать API' }),
  ).toBeVisible();
  for (const page of [sprintPage, boardPage]) {
    expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  }
});

test('Anna sees the Pulse on the board right after she blocks and moves an issue', async ({
  sprint: { anna, boardPath },
}) => {
  const page = await anna.openPage();
  // The poll timer starts again with each answer. So a new score that shows sooner than one
  // interval after the previous answer cannot come from a poll.
  let pulseAnsweredAt = 0;
  page.on('response', (response) => {
    if (response.url().endsWith('/pulse')) pulseAnsweredAt = Date.now();
  });
  const answerTo = (method: string, path: string) =>
    page.waitForResponse(
      (response) => response.request().method() === method && response.url().endsWith(path),
    );

  await page.goto(boardPath);
  await expect(boardPulse(page, 100, 'Ровный ритм')).toBeVisible();
  const column = (name: string) => page.getByRole('region', { name: new RegExp(`^${name}`) });
  await cardIn(column('In Progress'), 'TKT-2').click();
  const card = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Описать API' }),
  });
  await card.getByRole('button', { name: 'Заблокировать' }).click();
  await page.getByRole('textbox', { name: 'Причина' }).fill('Ждём доступ');

  let previousAnswerAt = pulseAnsweredAt;
  let answer = answerTo('PUT', '/issues/TKT-2/blocker');
  await page.getByRole('button', { name: 'Сохранить' }).click();
  expect((await answer).ok(), 'issue was not blocked').toBe(true);
  // The open card hides the board from the accessibility tree, but the widget stays on the screen.
  await expect(boardPulse(page, 76, 'Сбивка', { includeHidden: true })).toBeVisible();
  expect(Date.now() - previousAnswerAt).toBeLessThan(POLL_MS);

  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expect(boardPulse(page, 76, 'Сбивка')).toBeVisible();

  previousAnswerAt = pulseAnsweredAt;
  answer = answerTo('PUT', '/issues/TKT-2/board-status');
  await dragCard(page, cardIn(column('In Progress'), 'TKT-2'), column('Done'));
  expect((await answer).status()).toBe(204);
  await expect(boardPulse(page, 100, 'Ровный ритм')).toBeVisible();
  expect(Date.now() - previousAnswerAt).toBeLessThan(POLL_MS);
  await expect(cardIn(column('Done'), 'TKT-2')).toBeVisible();
});
