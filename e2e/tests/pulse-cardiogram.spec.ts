import { expect, test, type Account } from '../fixtures';
import { insertPulseSnapshots } from '../support/pulse-snapshots';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

// The scheduler of the backend works in real time and saves snapshots of the active test sprints.
// Those dates are before a sprint of 2049, so they never get on its chart.
// Monday, 10:00 in Moscow. It is the sixth of the ten working days of the sprint.
const MONDAY = '2049-01-11T07:00:00Z';
const SETUP = '2049-01-04T07:00:00Z';
const SPRINT_DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

test.use({ now: MONDAY });

test('Anna sees the cardiogram with a day without data and the score of each day', async ({
  playwright,
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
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
  // There is no snapshot of 7 January.
  await insertPulseSnapshots({ organizationId: acme.id, sprintId }, [
    { date: '2049-01-04', score: 100 },
    { date: '2049-01-05', score: 92 },
    { date: '2049-01-06', score: 84 },
    { date: '2049-01-08', score: 72 },
  ]);
  const answer = await anna.api.get(`${projectUrl(acme, takt)}/sprints/${sprintId}/pulse`);
  expect(answer.status(), 'pulse was not read').toBe(200);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
  const pulse = page.getByRole('region', { name: 'Пульс спринта' });
  const chart = pulse.getByRole('img', {
    name: 'Кардиограмма: индекс по дням спринта, сегодня 79 из 100',
    exact: true,
  });
  await expect(chart).toBeVisible();

  // The parts of the drawing have no accessible names. A unit of x is a working day, and y is
  // 100 minus the score. The points of 4-6 and 8-11 January leave the place of 7 January empty.
  const points = chart.locator('[data-slot="cardiogram-point"]');
  await expect(points).toHaveCount(5);
  for (const [index, [x, y]] of [
    ['0.5', '0'],
    ['1.5', '8'],
    ['2.5', '16'],
    ['4.5', '28'],
    ['5.5', '21'],
  ].entries()) {
    await expect(points.nth(index)).toHaveAttribute('x1', x!);
    await expect(points.nth(index)).toHaveAttribute('y1', y!);
  }
  const lines = chart.locator('[data-slot="cardiogram-line"]');
  await expect(lines).toHaveCount(2);
  await expect(lines.first()).toHaveAttribute('points', '0.5,0 1.5,8 2.5,16');
  await expect(lines.last()).toHaveAttribute('points', '4.5,28 5.5,21');
  // The scale has all ten days, so the four future ones stay empty.
  const drawing = chart
    .locator('svg')
    .filter({ has: page.locator('[data-slot="cardiogram-point"]') });
  await expect(drawing).toHaveAttribute('viewBox', '0 0 10 100');

  const button = pulse.getByRole('button', { name: 'Показать по дням' });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  const table = pulse.getByRole('table', { name: 'Индекс по дням' });
  await expect(table).toHaveCount(0);
  await button.click();
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(table.getByRole('columnheader')).toHaveText(['День', 'Индекс', 'Зона']);
  // The header row and the six days up to today.
  await expect(table.getByRole('row')).toHaveText([
    /^День\s*Индекс\s*Зона$/,
    /^4 янв\.\s*100\s*Ровный ритм$/,
    /^5 янв\.\s*92\s*Ровный ритм$/,
    /^6 янв\.\s*84\s*Ровный ритм$/,
    /^7 янв\.\s*нет данных\s*—$/,
    /^8 янв\.\s*72\s*Сбивка$/,
    /^11 янв\.\s*сегодня\s*79\s*Сбивка$/,
  ]);
});
