import type { Locator, Page } from '@playwright/test';
import { expect, test as base, type Account, type OrganizationSummary } from '../fixtures';
import { joinOrganization } from '../support/organization-members';
import { insertPulseSnapshots } from '../support/pulse-snapshots';
import { createSprint, moveIssue, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// The scheduler of the backend works in real time and saves snapshots of the active test sprints.
// Those dates are before a sprint of 2049, so they never get on its chart.
// Monday, 10:00 in Moscow. It is the sixth of the ten working days of the sprint.
const MONDAY = '2049-01-11T07:00:00Z';
const SETUP = '2049-01-04T07:00:00Z';
const SPRINT_DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

/** One animation of the widget, as it was when its element came to the page. */
interface Motion {
  name: string;
  /** The whole time of the animation with all its repeats. */
  totalMs: number;
}

type MotionWindow = Window & { pulseMotions: Motion[] };

/**
 * Notes the animations of every heart and light that come to the page. The observer runs before
 * the next frame, so the record does not depend on how fast the test looks at the widget.
 */
function recordMotions(page: Page) {
  return page.addInitScript(() => {
    const motions: Motion[] = [];
    (window as unknown as MotionWindow).pulseMotions = motions;
    const selector = '[data-slot="pulse-heart"], [data-slot="cardiogram-sweep"]';
    new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.addedNodes])) {
        if (!(node instanceof Element)) continue;
        const inside = [...node.querySelectorAll(selector)];
        for (const element of node.matches(selector) ? [node, ...inside] : inside) {
          for (const animation of element.getAnimations()) {
            motions.push({
              name: (animation as CSSAnimation).animationName,
              totalMs: Number(animation.effect!.getComputedTiming().activeDuration),
            });
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

const motionsOf = (page: Page) =>
  page.evaluate(() => (window as unknown as MotionWindow).pulseMotions);

const forgetMotions = (page: Page) =>
  page.evaluate(() => {
    (window as unknown as MotionWindow).pulseMotions.length = 0;
  });

const runningMotions = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation instanceof CSSAnimation && animation.animationName.startsWith('pulse-'),
        ).length,
  );

/** The heart beat and the light ran for 4.8 s in the skip zone, and now both are still. */
async function expectMotionThatStops(page: Page) {
  await expect
    .poll(async () => (await motionsOf(page)).map((motion) => motion.name))
    .toEqual(expect.arrayContaining(['pulse-beat', 'pulse-sweep']));
  for (const motion of await motionsOf(page)) expect(motion.totalMs).toBeCloseTo(4800, 0);
  await expect.poll(() => runningMotions(page), { timeout: 20_000 }).toBe(0);
}

const boardPulse = (page: Page, score: number) =>
  page.getByRole('link', { name: `Пульс спринта: ${score} из 100, Сбивка`, exact: true });

const pulseSection = (page: Page) => page.getByRole('region', { name: 'Пульс спринта' });

/** The paragraphs of the score and the zone of the sprint page. */
const sectionScore = (page: Page) =>
  pulseSection(page)
    .getByRole('paragraph')
    .filter({ hasText: /^(\d+ из 100|Сбивка)$/ });

/** The mini cardiogram of the days 100, 92, 84, none, 72 and 79. */
async function expectMiniCardiogram(widget: Locator) {
  const points = widget.locator('[data-slot="cardiogram-point"]');
  await expect(points).toHaveCount(5);
  const lines = widget.locator('[data-slot="cardiogram-line"]');
  await expect(lines).toHaveCount(2);
  await expect(lines.first()).toHaveAttribute('points', '0.5,0 1.5,8 2.5,16');
  await expect(lines.last()).toHaveAttribute('points', '4.5,28 5.5,21');
  // The scale has all ten days, so the four future ones stay empty.
  await expect(widget.locator('svg[viewBox="0 0 10 100"]').first()).toBeVisible();
}

interface Sprint79 {
  anna: Account;
  acme: OrganizationSummary;
  boardPath: string;
  sprintPath: string;
}

/**
 * «Спринт 1» of TKT with Anna as its only member. Its score is 79 today, and 7 January has no
 * snapshot.
 */
const test = base.extend<{ sprint: Sprint79 }>({
  sprint: async (
    {
      playwright,
      createAccount,
      verifyEmail,
      createOrganization,
      createProject,
      createIssue,
      updateIssue,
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

    // The history of an issue never goes back in time, so the sprint is prepared on its first day.
    const setup: Account = {
      ...anna,
      api: await playwright.request.newContext({
        storageState: await anna.api.storageState(),
        extraHTTPHeaders: { 'X-Takt-Now': SETUP },
      }),
    };
    const sprintId = await createSprint(setup, acme, takt, 'Спринт 1', SPRINT_DATES);
    const issueKeys: string[] = [];
    let previousId: string | null = null;
    for (const storyPoints of [5, 2, 13]) {
      const issue = await createIssue(setup, acme, takt, {
        type: 'task',
        title: `Задача на ${storyPoints} SP`,
        storyPoints,
      });
      await moveIssue(setup, acme, takt, issue.id, sprintId, previousId);
      issueKeys.push(issue.key);
      previousId = issue.id;
    }
    await startSprint(setup, acme, takt, sprintId, { goal: 'Запустить', ...SPRINT_DATES });
    await setup.api.dispose();
    // 13 of 20 SP are left on 11 January, which gives the score of 79.
    for (const key of issueKeys.slice(0, 2)) {
      await updateIssue(anna, acme, takt, key, { status: 'done' });
    }
    await insertPulseSnapshots({ organizationId: acme.id, sprintId }, [
      { date: '2049-01-04', score: 100 },
      { date: '2049-01-05', score: 92 },
      { date: '2049-01-06', score: 84 },
      { date: '2049-01-08', score: 72 },
    ]);
    await use({
      anna,
      acme,
      boardPath: `/o/${acme.slug}/p/TKT/board`,
      sprintPath: `/o/${acme.slug}/p/TKT/sprints/1`,
    });
  },
});

test.use({ now: MONDAY });

test('Anna and a viewer see the Pulse on the board, and it moves again after a check-in', async ({
  sprint: { anna, acme, boardPath, sprintPath },
  createAccount,
  verifyEmail,
  inviteMembers,
}) => {
  // Gleb stays outside the project, so he reads it as a Viewer.
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await anna.openPage();
  await recordMotions(page);
  await page.goto(boardPath);
  const widget = boardPulse(page, 79);
  await expect(widget).toBeVisible();
  await expect(widget.getByText('79', { exact: true })).toBeVisible();
  const zone = widget.getByRole('paragraph').filter({ hasText: 'Сбивка' });
  await expect(zone).toBeVisible();
  await expect(zone.locator('svg')).toHaveCount(1);
  await expect(widget.locator('[data-slot="pulse-heart"]')).toBeVisible();
  await expectMiniCardiogram(widget);
  await expectMotionThatStops(page);

  const glebPage = await gleb.openPage();
  await glebPage.goto(boardPath);
  await expect(boardPulse(glebPage, 79)).toBeVisible();
  await expect(boardPulse(glebPage, 79).getByText('Сбивка', { exact: true })).toBeVisible();

  // A reload would drop this mark from the window.
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));
  await widget.click();
  await expect(page).toHaveURL(sprintPath);
  await expect(sectionScore(page)).toHaveText(['79 из 100', 'Сбивка']);
  await expect(page.getByText('79 из 100', { exact: true })).toHaveCount(1);
  await expect(pulseSection(page).locator('[data-slot="pulse-heart"]')).toBeVisible();
  await expect(page.locator('[data-slot="pulse-heart"]')).toHaveCount(1);
  await expect(page.getByRole('img', { name: /^Кардиограмма/ })).toHaveCount(1);
  await expect(page.locator('[data-slot="cardiogram-point"]')).toHaveCount(5);
  await expect.poll(() => runningMotions(page), { timeout: 20_000 }).toBe(0);

  await forgetMotions(page);
  await page.getByRole('button', { name: 'Чек-ин', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Чек-ин' });
  await dialog.getByRole('textbox', { name: 'Что сделал' }).fill('Настроила CI');
  await dialog.getByRole('textbox', { name: 'Что планирую' }).fill('Описать API');
  await dialog.getByRole('radio', { name: '1 из 5' }).check();
  await dialog.getByRole('button', { name: 'Отправить' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(sectionScore(page)).toHaveText(['72 из 100', 'Сбивка']);
  await expectMotionThatStops(page);

  await page.getByRole('link', { name: 'Доска', exact: true }).click();
  await expect(boardPulse(page, 72)).toBeVisible();
  await expect(boardPulse(page, 72).getByText('72', { exact: true })).toBeVisible();
  await expect(boardPulse(page, 79)).toHaveCount(0);
  expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
});

test('nothing of the widget moves when Anna asks for reduced motion', async ({
  sprint: { anna, boardPath, sprintPath },
}) => {
  const page = await anna.openPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await recordMotions(page);

  /** The global rule cuts each animation to 0.01 ms, so the elements stay in their rest state. */
  async function expectNoMotion() {
    await expect.poll(async () => (await motionsOf(page)).length).toBeGreaterThan(0);
    for (const motion of await motionsOf(page)) expect(motion.totalMs).toBeLessThan(1);
    await expect.poll(() => runningMotions(page)).toBe(0);
  }

  await page.goto(boardPath);
  const widget = boardPulse(page, 79);
  await expect(widget.getByText('79', { exact: true })).toBeVisible();
  await expect(widget.getByText('Сбивка', { exact: true })).toBeVisible();
  await expect(widget.locator('[data-slot="pulse-heart"]')).toBeVisible();
  await expectMiniCardiogram(widget);
  await expectNoMotion();

  await page.goto(sprintPath);
  await expect(sectionScore(page)).toHaveText(['79 из 100', 'Сбивка']);
  await expect(pulseSection(page).locator('[data-slot="pulse-heart"]')).toBeVisible();
  await expect(page.getByRole('img', { name: /^Кардиограмма/ })).toBeVisible();
  await expectNoMotion();
});
