import type { Page } from '@playwright/test';
import { expect, test, type Account } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// Monday, 10:00 in Moscow. It is the sixth of the ten working days of the sprint.
const MONDAY = '2027-01-11T07:00:00Z';
// The history of an issue never goes back in time, so the data is prepared before the days under test.
const SETUP = '2027-01-04T07:00:00Z';
// An issue in work since Friday is not stale on Monday yet.
const FRIDAY = '2027-01-08T09:00:00Z';
const SPRINT_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

test.use({ now: MONDAY });

const pulseScore = (page: Page) =>
  page.getByRole('region', { name: 'Пульс спринта' }).getByRole('paragraph');

/** The answer of the Pulse API for the account. */
async function readPulse(account: Account, url: string) {
  const response = await account.api.get(url);
  expect(response.status(), 'pulse was not read').toBe(200);
  return (await response.json()) as unknown;
}

test('Boris sees the Pulse drop after his check-in, and Viewer Gleb sees it after the scope grows', async ({
  playwright,
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  addProjectMember,
  createIssue,
}) => {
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
  // Gleb stays outside the project, so he reads it as a Viewer.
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

  for (const [key, status] of [
    [login.key, 'done'],
    [api.key, 'in_progress'],
  ] as const) {
    const changed = await boris.api.patch(`${projectUrl(acme, takt)}/issues/${key}`, {
      headers: { Origin: APP_ORIGIN, 'X-Takt-Now': FRIDAY },
      data: { status },
    });
    expect(changed.status(), 'status was not changed').toBe(200);
  }

  const pulseUrl = `${projectUrl(acme, takt)}/sprints/${sprintId}/pulse`;
  const sprintPath = `/o/${acme.slug}/p/TKT/sprints/1`;

  const page = await boris.openPage();
  await page.goto(sprintPath);
  await expect(pulseScore(page)).toHaveText(['100 из 100', 'Ровный ритм']);
  expect(await readPulse(anna, pulseUrl)).toEqual({ score: 100, zone: 'steady' });
  // A reload would drop this mark from the window.
  await page.evaluate(() => Object.assign(window, { notReloaded: true }));

  await page.getByRole('button', { name: 'Чек-ин', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Чек-ин' });
  await dialog.getByRole('textbox', { name: 'Что сделал' }).fill('Описывал API');
  await dialog.getByRole('textbox', { name: 'Что планирую' }).fill('Доделать API');
  await dialog.getByRole('textbox', { name: 'Блокеры' }).fill('Жду доступ к серверу');
  await dialog.getByRole('radio', { name: '1 из 5' }).check();
  await dialog.getByRole('combobox', { name: 'Заблокированные задачи' }).click();
  const list = page.getByRole('listbox', { name: 'Заблокированные задачи' });
  await list.getByRole('option', { name: new RegExp(`^${api.key} `) }).click();
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Отправить' }).click();
  await page
    .getByRole('alertdialog', { name: 'Заблокировать задачи?' })
    .getByRole('button', { name: 'Заблокировать и отправить' })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await expect(pulseScore(page)).toHaveText(['67 из 100', 'Сбивка']);
  expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  expect(await readPulse(anna, pulseUrl)).toEqual({ score: 67, zone: 'skip' });

  const extra = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Настроить CI',
    storyPoints: 8,
  });
  await moveIssue(anna, acme, takt, extra.id, sprintId, api.id);

  const glebPage = await gleb.openPage();
  await glebPage.goto(sprintPath);
  await expect(pulseScore(glebPage)).toHaveText(['21 из 100', 'Аритмия']);
  // Gleb has no `check_in` permission.
  const mine = await gleb.api.get(`${projectUrl(acme, takt)}/sprints/${sprintId}/check-ins/mine`);
  expect(mine.status()).toBe(403);
  const expected = { score: 21, zone: 'arrhythmia' };
  expect(await readPulse(gleb, pulseUrl)).toEqual(expected);
  expect(await readPulse(anna, pulseUrl)).toEqual(expected);
});
