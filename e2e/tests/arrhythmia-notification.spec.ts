import type { Page } from '@playwright/test';
import { expect, test as base, type Account } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';
const HEADERS = { Origin: APP_ORIGIN };

// The other Pulse specs use January 2049, so this sprint takes the first half of February.
// Monday, 10:00 in Moscow. It is the sixth of the ten working days of the sprint.
const MONDAY = '2049-02-08T07:00:00Z';
// The history of an issue never goes back in time, so the data is prepared before the days under test.
const SETUP = '2049-02-01T07:00:00Z';
// An issue in work since Friday is not stale on Monday yet.
const FRIDAY = '2049-02-05T09:00:00Z';
const SPRINT_DATES = { startDate: '2049-02-01', endDate: '2049-02-14' };

const ARRHYTHMIA_TEXT = 'Пульс спринта в зоне «Аритмия»: 35 из 100';

const bell = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Уведомления/ });
const center = (page: Page) => page.getByRole('dialog', { name: 'Уведомления' });
const centerRows = (page: Page) =>
  center(page).getByRole('list', { name: 'Список уведомлений' }).getByRole('listitem');

const pulseSection = (page: Page) => page.getByRole('region', { name: 'Пульс спринта' });

/** The paragraphs of the score and the zone of the sprint page. */
const sectionScore = (page: Page) =>
  pulseSection(page)
    .getByRole('paragraph')
    .filter({ hasText: /^(\d+ из 100|Ровный ритм|Сбивка|Аритмия)$/ })
    // The table of the days names the zone of each day.
    .and(page.locator(':not(table *)'));

async function expectUnreadCount(page: Page, count: number) {
  await expect(bell(page)).toHaveAccessibleName(
    count > 0 ? `Уведомления: ${count}` : 'Уведомления',
  );
  // The text of the button is the badge.
  await expect(bell(page)).toHaveText(count > 0 ? String(count) : '');
}

/** Opens a page and waits for its notification list. An empty bell proves nothing before that. */
async function openWithNotifications(page: Page, path: string) {
  const loaded = page.waitForResponse((response) => response.url().endsWith('/notifications'));
  await page.goto(path);
  expect((await loaded).status()).toBe(200);
}

interface Team {
  anna: Account;
  vera: Account;
  boris: Account;
  gleb: Account;
  homePath: string;
  sprintPath: string;
  blockApi: () => Promise<void>;
  unblockApi: () => Promise<void>;
}

/**
 * «Спринт 1» of TKT: Lead Anna, Scrum Master Vera, developer Boris and Viewer Gleb. TKT-1 is in To
 * Do and TKT-2 is in work at Boris since Friday, so the score is 59 today and a blocked TKT-2 gives
 * 35. The 59 is saved, and nobody has a notification.
 */
const test = base.extend<{ team: Team }>({
  team: async (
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
      headers: HEADERS,
      data: { timezone: 'Europe/Moscow' },
    });
    expect(timezone.ok(), 'timezone was not set').toBe(true);
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });

    const join = async (
      name: string,
      role: 'member' | 'viewer',
      scrumRole?: 'scrum_master' | 'developer',
    ) => {
      const account = await createAccount(name);
      await verifyEmail(account);
      await joinOrganization(account, acme, (emails) => inviteMembers(anna, acme, emails));
      await addProjectMember(anna, acme, takt, {
        membershipId: await membershipIdOf(anna, acme, account),
        role,
        scrumRole,
      });
      return account;
    };
    const vera = await join('Вера', 'member', 'scrum_master');
    const boris = await join('Борис', 'member', 'developer');
    const gleb = await join('Глеб', 'viewer');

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

    const membersResponse = await anna.api.get(`${projectUrl(acme, takt)}/members`);
    const members = (await membersResponse.json()) as Array<{ userId: string; name: string }>;
    const borisId = members.find((member) => member.name === 'Борис')?.userId;
    expect(borisId, 'Boris is not a project member').toBeDefined();

    // Boris takes the issue himself, so the assignment does not notify him.
    const issueUrl = `${projectUrl(acme, takt)}/issues/${api.key}`;
    const taken = await boris.api.patch(issueUrl, {
      headers: { ...HEADERS, 'X-Takt-Now': FRIDAY },
      data: { assigneeId: borisId, status: 'in_progress' },
    });
    expect(taken.status(), 'issue was not taken').toBe(200);

    // This saves the score of today, so the block is a move into the arrhythmia zone.
    const pulse = await boris.api.get(`${projectUrl(acme, takt)}/sprints/${sprintId}/pulse`);
    expect(await pulse.json()).toMatchObject({ score: 59 });

    await use({
      anna,
      vera,
      boris,
      gleb,
      homePath: `/o/${acme.slug}`,
      sprintPath: `/o/${acme.slug}/p/TKT/sprints/1`,
      blockApi: async () => {
        const blocked = await boris.api.put(`${issueUrl}/blocker`, {
          headers: HEADERS,
          data: { reason: 'Ждём доступ', blockingIssueId: null },
        });
        expect(blocked.ok(), 'issue was not blocked').toBe(true);
      },
      unblockApi: async () => {
        const unblocked = await boris.api.delete(`${issueUrl}/blocker`, { headers: HEADERS });
        expect(unblocked.ok(), 'issue was not unblocked').toBe(true);
      },
    });
  },
});

test.use({ now: MONDAY });

test('Lead Anna and Scrum Master Vera learn about the arrhythmia that Viewer Gleb reads first', async ({
  team: { anna, vera, boris, gleb, homePath, sprintPath, blockApi },
}) => {
  await blockApi();

  const glebPage = await gleb.openPage();
  await glebPage.goto(sprintPath);
  await expect(sectionScore(glebPage)).toHaveText(['35 из 100', 'Аритмия']);

  const annaPage = await anna.openPage();
  await annaPage.goto(homePath);
  await expectUnreadCount(annaPage, 1);
  const veraPage = await vera.openPage();
  await veraPage.goto(homePath);
  await expectUnreadCount(veraPage, 1);

  // The notifications exist by now, so these two lists are loaded after their creation.
  const borisPage = await boris.openPage();
  for (const [page, path] of [
    [borisPage, homePath],
    [glebPage, sprintPath],
  ] as const) {
    await openWithNotifications(page, path);
    await bell(page).click();
    await expect(center(page).getByText('Уведомлений пока нет')).toBeVisible();
    await expectUnreadCount(page, 0);
  }

  await bell(annaPage).click();
  const rows = centerRows(annaPage);
  await expect(rows).toHaveCount(1);
  await expect(rows.getByText(ARRHYTHMIA_TEXT, { exact: true })).toBeVisible();
  await expect(rows.getByText('TKT', { exact: true })).toBeVisible();
  await expect(rows.getByText('Спринт 1', { exact: true })).toBeVisible();
  await expect(rows.getByRole('time')).toBeVisible();
  await expect(rows.getByText('Не прочитано')).toHaveCount(1);
  // The icon is hidden from screen readers, so it has no role or name to find it by.
  await expect(rows.locator('svg.lucide-heart-crack')).toBeVisible();
  await expect(rows).not.toContainText(/Анна|Борис|Вера|Глеб|Удалённый пользователь/);

  const marked = annaPage.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().endsWith('/read'),
  );
  await rows.getByRole('link').click();
  expect((await marked).status()).toBe(204);
  await expect(annaPage).toHaveURL(sprintPath);
  await expect(center(annaPage)).toBeHidden();
  await expect(sectionScore(annaPage)).toHaveText(['35 из 100', 'Аритмия']);
  const flowReason = pulseSection(annaPage)
    .getByRole('list', { name: 'Причины снижения' })
    .getByRole('listitem')
    .filter({ has: annaPage.getByRole('paragraph').getByText('Блокеры и застой') });
  await expect(flowReason.getByRole('link', { name: 'TKT-2 Описать API' })).toBeVisible();
  await expectUnreadCount(annaPage, 0);
});

test('Anna gets no second notification when the Pulse returns to the arrhythmia the same day', async ({
  team: { anna, boris, homePath, sprintPath, blockApi, unblockApi },
}) => {
  await blockApi();
  const borisPage = await boris.openPage();
  await borisPage.goto(sprintPath);
  await expect(sectionScore(borisPage)).toHaveText(['35 из 100', 'Аритмия']);

  const annaPage = await anna.openPage();
  await annaPage.goto(homePath);
  await expectUnreadCount(annaPage, 1);
  await bell(annaPage).click();
  const rows = centerRows(annaPage);
  const marked = annaPage.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().endsWith('/read'),
  );
  await rows.getByRole('button', { name: 'Отметить прочитанным' }).click();
  expect((await marked).status()).toBe(204);
  await expectUnreadCount(annaPage, 0);

  // Each new load reads the stale Pulse, so it is saved before the next change.
  await unblockApi();
  await borisPage.reload();
  await expect(sectionScore(borisPage)).toHaveText(['59 из 100', 'Сбивка']);
  await blockApi();
  await borisPage.reload();
  await expect(sectionScore(borisPage)).toHaveText(['35 из 100', 'Аритмия']);

  await openWithNotifications(annaPage, homePath);
  await bell(annaPage).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(ARRHYTHMIA_TEXT);
  await expect(rows.getByText('Не прочитано')).toHaveCount(0);
  await expectUnreadCount(annaPage, 0);
});
