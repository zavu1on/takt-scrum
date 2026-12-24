import type { Page, Response } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type IssueSummary,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

type CreateIssue = (
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issue: { type: 'task'; title: string },
) => Promise<IssueSummary>;

async function createIssues(
  createIssue: CreateIssue,
  anna: Account,
  org: OrganizationSummary,
  project: ProjectSummary,
  titles: string[],
) {
  const issues: IssueSummary[] = [];
  for (const title of titles) {
    issues.push(await createIssue(anna, org, project, { type: 'task', title }));
  }
  return issues;
}

/**
 * Starts listening for the responses of `count` move requests. The frontend ranks optimistically,
 * so the list changes before the server answers; await the result before reloading the page.
 * Call it before the action that sends the requests.
 */
function collectMoveResponses(page: Page, count: number): Promise<Response[]> {
  return new Promise((resolve) => {
    const responses: Response[] = [];
    const onResponse = (response: Response) => {
      if (response.request().method() !== 'PUT' || !response.url().includes('/backlog-position')) {
        return;
      }
      responses.push(response);
      if (responses.length === count) {
        page.off('response', onResponse);
        resolve(responses);
      }
    };
    page.on('response', onResponse);
  });
}

async function expectMovesSaved(moves: Promise<Response[]>) {
  for (const response of await moves) {
    expect(response.status()).toBe(204);
  }
}

/** Drags with real mouse events: dnd-kit needs several moves after the 4px activation distance. */
async function dragHandleAbove(page: Page, handleName: string, targetRow: string) {
  const handle = page.getByRole('button', { name: handleName });
  const target = page.getByRole('listitem').filter({ hasText: targetRow });
  const from = (await handle.boundingBox())!;
  const to = (await target.boundingBox())!;
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  const endY = to.y + 2;
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(startX, startY + ((endY - startY) * i) / steps);
  }
  await page.mouse.up();
}

test('lead drags an issue with the mouse and the keyboard and sees the order after a reload', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createIssues(createIssue, anna, acme, takt, ['Первая', 'Вторая', 'Третья']);
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const rows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);

  const moves = collectMoveResponses(page, 2);
  await dragHandleAbove(page, 'Переместить TKT-3', 'TKT-1');
  await expect(rows).toHaveText([/TKT-3/, /TKT-1/, /TKT-2/]);

  await page.getByRole('button', { name: 'Переместить TKT-3' }).focus();
  await page.keyboard.press('Space');
  // Each step waits for the live announcement: the lifted row hands focus over asynchronously.
  await expect(page.getByRole('status').filter({ hasText: 'TKT-3' })).toHaveText(/позицию 1 из 3/);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('status').filter({ hasText: 'TKT-3' })).toHaveText(/позицию 2 из 3/);
  await page.keyboard.press('Space');
  await expect(rows).toHaveText([/TKT-1/, /TKT-3/, /TKT-2/]);

  await page.getByRole('button', { name: 'Переместить TKT-1' }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByRole('status').filter({ hasText: 'TKT-1' })).toHaveText(/позицию 1 из 3/);
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('status').filter({ hasText: 'TKT-1' })).toHaveText(/позицию 2 из 3/);
  await page.keyboard.press('Escape');
  await expect(rows).toHaveText([/TKT-1/, /TKT-3/, /TKT-2/]);

  await expectMovesSaved(moves);
  await page.reload();
  await expect(rows).toHaveText([/TKT-1/, /TKT-3/, /TKT-2/]);
});

test('lead moves an issue with Tab, arrows and Alt+arrows', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createIssues(createIssue, anna, acme, takt, ['Первая', 'Вторая', 'Третья']);
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);

  const rows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveCount(3);

  // The list is one tab stop: Tab from the «Создать спринт» button above the list enters the list.
  await page.getByRole('button', { name: 'Создать спринт' }).focus();
  await page.keyboard.press('Tab');
  await expect(rows.filter({ hasText: 'TKT-1' })).toBeFocused();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(rows.filter({ hasText: 'TKT-3' })).toBeFocused();

  const moves = collectMoveResponses(page, 2);
  await page.keyboard.press('Alt+ArrowUp');
  await page.keyboard.press('Alt+ArrowUp');
  await expect(rows).toHaveText([/TKT-3/, /TKT-1/, /TKT-2/]);
  await expect(rows.filter({ hasText: 'TKT-3' })).toBeFocused();

  await expectMovesSaved(moves);
  await page.reload();
  await expect(rows).toHaveText([/TKT-3/, /TKT-1/, /TKT-2/]);
});

test('implicit viewer sees no handles, Alt+ArrowUp changes nothing and the API answers 403', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const [first] = await createIssues(createIssue, anna, acme, takt, ['Первая', 'Вторая']);
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
  const rows = page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
  await expect(rows).toHaveText([/TKT-1/, /TKT-2/]);
  await expect(page.getByRole('button', { name: /^Переместить/ })).toHaveCount(0);

  const second = rows.filter({ hasText: 'TKT-2' });
  await second.focus();
  await expect(second).toBeFocused();
  await page.keyboard.press('Alt+ArrowUp');

  await page.reload();
  await expect(rows).toHaveText([/TKT-1/, /TKT-2/]);

  const response = await gleb.api.put(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/${first!.id}/backlog-position`,
    { headers: { Origin: APP_ORIGIN }, data: { afterIssueId: null } },
  );
  expect(response.status()).toBe(403);
});
