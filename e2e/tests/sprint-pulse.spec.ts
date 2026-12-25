import type { Page } from '@playwright/test';
import { expect, test, type Account } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// The scheduler of the backend works in real time and saves snapshots of the active test sprints.
// Those dates are before a sprint of 2049, so they never break the comparison of the pulse answer.
// Monday, 10:00 in Moscow. It is the sixth of the ten working days of the sprint.
const MONDAY = '2049-01-11T07:00:00Z';
// The history of an issue never goes back in time, so the data is prepared before the days under test.
const SETUP = '2049-01-04T07:00:00Z';
// An issue in work since Friday is not stale on Monday yet.
const FRIDAY = '2049-01-08T09:00:00Z';
const SPRINT_DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

test.use({ now: MONDAY });

const pulseSection = (page: Page) => page.getByRole('region', { name: 'Пульс спринта' });

/** The paragraphs of the score and the zone. The reasons and the tables have their own. */
const pulseScore = (page: Page) =>
  pulseSection(page)
    .getByRole('paragraph')
    .filter({ hasText: /^(\d+ из 100|Ровный ритм|Сбивка|Аритмия)$/ })
    // The table of the days names the zone of each day.
    .and(page.locator(':not(table *)'));

const pulseReasons = (page: Page) =>
  pulseSection(page).getByRole('list', { name: 'Причины снижения' });

const cardiogramChart = (page: Page, score: number) =>
  pulseSection(page).getByRole('img', {
    name: `Кардиограмма: индекс по дням спринта, сегодня ${score} из 100`,
    exact: true,
  });

const daysTable = (page: Page) => pulseSection(page).getByRole('table', { name: 'Индекс по дням' });

/** The row of today in the open table of the days. */
const todayRow = (page: Page) => daysTable(page).getByRole('row', { name: /^11 янв\./ });

/** The cells with the value and the weight of a component in the open breakdown. */
const breakdownCells = (page: Page, component: string) =>
  pulseSection(page)
    .getByRole('row', { name: new RegExp(`^${component} `) })
    .getByRole('cell');

// The name, the explanation and the hint of a reason.
const FLOW_REASON = [
  'Блокеры и застой',
  '1 задача заблокирована или без движения > 2 дн.',
  'Разберите блокеры первыми; можно попросить помощи у команды',
];

/** A component of the Pulse answer. The server does not round the shares. */
const component = (kind: string, value: number | null, weight: number | null) => ({
  kind,
  value: value === null ? null : (expect.closeTo(value, 4) as unknown),
  weight: weight === null ? null : (expect.closeTo(weight, 4) as unknown),
});

/** The flow reason of the Pulse answer with the one blocked issue. */
const blockedReason = (issue: { id: string; key: string }) => ({
  kind: 'flow',
  quietDays: 2,
  issues: [{ id: issue.id, key: issue.key, title: 'Описать API', state: 'blocked' }],
});

/** The cardiogram of the Pulse answer on Monday. No day has a snapshot, so only today has a score. */
const cardiogram = (score: number, zone: string) => ({
  today: '2049-01-11',
  days: ['04', '05', '06', '07', '08', '11', '12', '13', '14', '15'].map((day) => ({
    date: `2049-01-${day}`,
    score: day === '11' ? score : null,
    zone: day === '11' ? zone : null,
  })),
});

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
  await expect(pulseSection(page).getByText('Заметных причин снижения нет')).toBeVisible();
  await expect(pulseReasons(page)).toHaveCount(0);
  const breakdownButton = page.getByRole('button', { name: 'Как считается пульс?' });
  await expect(breakdownButton).toHaveAttribute('aria-expanded', 'false');
  await breakdownButton.click();
  await expect(breakdownButton).toHaveAttribute('aria-expanded', 'true');
  // Without check-ins the confidence is left out, and the other four share its weight.
  await expect(breakdownCells(page, 'Темп')).toHaveText(['100%', '41%']);
  await expect(breakdownCells(page, 'Стабильность скоупа')).toHaveText(['100%', '24%']);
  await expect(breakdownCells(page, 'Блокеры и застой')).toHaveText(['100%', '24%']);
  await expect(breakdownCells(page, 'Нагрузка')).toHaveText(['100%', '12%']);
  await expect(breakdownCells(page, 'Самочувствие')).toHaveText(['нет данных', '—']);
  expect(await readPulse(anna, pulseUrl)).toEqual({
    score: 100,
    zone: 'steady',
    components: [
      component('pace', 1, 0.35 / 0.85),
      component('scope', 1, 0.2 / 0.85),
      component('flow', 1, 0.2 / 0.85),
      component('wip', 1, 0.1 / 0.85),
      component('confidence', null, null),
    ],
    reasons: [],
    cardiogram: cardiogram(100, 'steady'),
  });
  await expect(cardiogramChart(page, 100)).toBeVisible();
  const daysButton = pulseSection(page).getByRole('button', { name: 'Показать по дням' });
  await daysButton.click();
  await expect(todayRow(page)).toHaveText(/^11 янв\.\s*сегодня\s*100\s*Ровный ритм$/);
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
  await expect(pulseReasons(page).getByRole('paragraph')).toHaveText([
    ...FLOW_REASON,
    'Самочувствие',
    'Уверенность команды упала до 1,0/5',
    'Спросите на дейли, что беспокоит команду',
  ]);
  const blockedLink = `${api.key} Описать API`;
  await expect(pulseReasons(page).getByRole('link')).toHaveText([blockedLink]);
  await expect(
    pulseReasons(page)
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: blockedLink }) })
      .last(),
  ).toContainText('Заблокирована');
  await expect(pulseSection(page).getByText('Заметных причин снижения нет')).toHaveCount(0);
  await expect(breakdownButton).toHaveAttribute('aria-expanded', 'true');
  await expect(breakdownCells(page, 'Самочувствие')).toHaveText(['15%', '15%']);
  await expect(breakdownCells(page, 'Темп')).toHaveText(['100%', '35%']);
  await expect(breakdownCells(page, 'Блокеры и застой')).toHaveText(['0%', '20%']);
  await expect(daysButton).toHaveAttribute('aria-expanded', 'true');
  await expect(todayRow(page)).toHaveText(/^11 янв\.\s*сегодня\s*67\s*Сбивка$/);
  await expect(cardiogramChart(page, 67)).toBeVisible();
  expect(await page.evaluate(() => 'notReloaded' in window)).toBe(true);
  expect(await readPulse(anna, pulseUrl)).toEqual({
    score: 67,
    zone: 'skip',
    components: [
      component('pace', 1, 0.35),
      component('scope', 1, 0.2),
      component('flow', 0, 0.2),
      component('wip', 1, 0.1),
      component('confidence', 0.15, 0.15),
    ],
    reasons: [blockedReason(api), { kind: 'confidence', average: 1 }],
    cardiogram: cardiogram(67, 'skip'),
  });

  const extra = await createIssue(anna, acme, takt, {
    type: 'task',
    title: 'Настроить CI',
    storyPoints: 8,
  });
  await moveIssue(anna, acme, takt, extra.id, sprintId, api.id);

  const glebPage = await gleb.openPage();
  await glebPage.goto(sprintPath);
  await expect(pulseScore(glebPage)).toHaveText(['21 из 100', 'Аритмия']);
  // These are all the paragraphs of the list, so there is no fourth reason.
  await expect(pulseReasons(glebPage).getByRole('paragraph')).toHaveText([
    'Темп',
    'Отставание от графика на 22% (≈4 SP)',
    'Обсудите на дейли, что можно снять из скоупа, не ломая цель спринта',
    'Стабильность скоупа',
    'После старта добавлено 8 SP (80% коммита)',
    'Новые задачи — в бэклог, если они не нужны для цели спринта',
    ...FLOW_REASON,
  ]);
  // Gleb has no `check_in` permission.
  const mine = await gleb.api.get(`${projectUrl(acme, takt)}/sprints/${sprintId}/check-ins/mine`);
  expect(mine.status()).toBe(403);
  const glebAnswer = await readPulse(gleb, pulseUrl);
  expect(glebAnswer).toEqual({
    score: 21,
    zone: 'arrhythmia',
    components: [
      // 13 of 18 SP remain on the fifth day of ten, so the lag is 2/9 against a limit of 0.3.
      component('pace', 1 - 2 / 9 / 0.3, 0.35),
      component('scope', 0, 0.2),
      component('flow', 0, 0.2),
      component('wip', 1, 0.1),
      component('confidence', 0.15, 0.15),
    ],
    reasons: [
      { kind: 'pace', unit: 'points', lag: expect.closeTo(2 / 9, 4) as unknown, size: 4 },
      {
        kind: 'scope',
        unit: 'points',
        added: { size: 8, share: 0.8 },
        removed: { size: 0, share: 0 },
      },
      blockedReason(api),
    ],
    cardiogram: cardiogram(21, 'arrhythmia'),
  });
  expect(await readPulse(anna, pulseUrl)).toEqual(glebAnswer);

  const glebLink = pulseReasons(glebPage).getByRole('link', { name: blockedLink });
  await expect(
    pulseReasons(glebPage)
      .getByRole('listitem')
      .filter({ has: glebPage.getByRole('link', { name: blockedLink }) })
      .last(),
  ).toContainText('Заблокирована');
  await glebLink.click();
  await expect(glebPage).toHaveURL(`/o/${acme.slug}/p/TKT/issues/${api.key}`);
  await expect(
    glebPage.getByRole('dialog').getByRole('heading', { name: 'Описать API' }),
  ).toBeVisible();
});
