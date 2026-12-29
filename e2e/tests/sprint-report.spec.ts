import type { Locator, Page } from '@playwright/test';
import { expect, test, type Account, type IssueSummary } from '../fixtures';
import { history } from '../support/history';
import { tabTo } from '../support/keyboard';
import { joinOrganization } from '../support/organization-members';
import { projectUrl } from '../support/sprint-board';

test.use({ now: '2027-01-10T08:00:00Z' });

const SPRINT_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

/** The server time of an hour of the day on which both sprints happen. */
const at = (hour: number) => `2027-01-05T${String(hour).padStart(2, '0')}:00:00Z`;

const report = (page: Page) => page.getByRole('region', { name: 'Отчёт по спринту' });

/** The number of the report that opens its list. */
const row = (page: Page, label: string) =>
  report(page).getByRole('button', { name: label, exact: true });

/** The open list of a number. It takes the name of its row. */
const listOf = (page: Page, label: string) =>
  report(page).getByRole('list', { name: label, exact: true }).getByRole('listitem');

/** One issue of a list: its link and every short text under it. */
async function expectIssue(item: Locator, key: string, details: string[]) {
  await expect(item.getByRole('link', { name: key, exact: true })).toBeVisible();
  for (const detail of details) {
    await expect(item.getByText(detail, { exact: true })).toBeVisible();
  }
}

const ROWS = {
  committed: 'Коммит: 3 задачи · 10 SP',
  added: 'Добавлено после старта: 1 задача · 3 SP',
  estimateChange: 'Изменение оценок: 1 задача · +2 SP',
  completed: 'Выполнено: 1 задача · 5 SP',
  carriedOver: 'Перенесено: 2 задачи · 8 SP',
  removed: 'Убрано: 1 задача · 2 SP',
};

/** The page of the completed «обычный спринт»: the numbers and the lists behind them. */
async function expectOrdinaryReport(page: Page) {
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();
  await expect(page.getByText('Завершён', { exact: true })).toBeVisible();
  await expect(page.getByText('Коммит: 10 SP · Выполнено: 5 SP', { exact: true })).toBeVisible();

  const section = report(page);
  await expect(section.getByRole('heading', { name: 'Вошло в спринт: 15 SP' })).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Чем закончилось: 15 SP' })).toBeVisible();
  await expect(
    section.getByText(
      'Коммит и добавленное посчитаны по оценке на момент попадания в спринт, а итог по последней оценке до завершения',
      { exact: true },
    ),
  ).toBeVisible();
  await expect(section.getByRole('button')).toHaveText(Object.values(ROWS));

  await row(page, ROWS.carriedOver).click();
  const carried = listOf(page, ROWS.carriedOver);
  await expect(carried).toHaveCount(2);
  await expectIssue(carried.nth(0), 'TKT-2', ['5 SP']);
  await expectIssue(carried.nth(1), 'TKT-4', ['3 SP']);

  await row(page, ROWS.committed).click();
  const committed = listOf(page, ROWS.committed);
  await expect(committed).toHaveCount(3);
  await expectIssue(committed.nth(0), 'TKT-1', ['5 SP', 'Выполнена']);
  await expectIssue(committed.nth(1), 'TKT-2', ['3 SP', 'Перенесена']);
  await expectIssue(committed.nth(2), 'TKT-3', ['2 SP', 'Убрана']);

  await row(page, ROWS.estimateChange).click();
  const changed = listOf(page, ROWS.estimateChange);
  await expect(changed).toHaveCount(1);
  await expectIssue(changed.first(), 'TKT-2', ['3 → 5 SP']);
  // An open list does not close the others.
  await expect(carried).toHaveCount(2);
}

/** Deletes an issue through the API at a server time. */
async function deleteIssue(account: Account, base: string, issue: IssueSummary, time: string) {
  const response = await account.api.delete(`${base}/issues/${issue.key}`, {
    headers: { Origin: 'http://localhost:3000', 'X-Takt-Now': time },
  });
  expect(response.status(), 'issue was not deleted').toBe(204);
}

test('the report of a completed sprint adds up for the lead and for a viewer and shows a deleted issue', async ({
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
  // A member of the organization outside the project is a Viewer of it.
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  // «Обычный спринт»: an issue added, an estimate changed and an issue removed after the start.
  const write = history(anna, acme, takt, SPRINT_DATES);
  const done = await write.createIssue(at(1), 'Первая', 5);
  const changed = await write.createIssue(at(1), 'Вторая', 3);
  const removed = await write.createIssue(at(1), 'Третья', 2);
  const sprint1 = await write.createSprint(at(1), 'Спринт 1');
  for (const issue of [done, changed, removed]) await write.move(at(2), issue, sprint1);
  await write.start(at(3), sprint1);
  const added = await write.createIssue(at(4), 'Четвёртая', 3);
  await write.move(at(5), added, sprint1);
  await write.update(at(6), changed, { storyPoints: 5 });
  await write.move(at(7), removed, null);
  await write.update(at(8), done, { status: 'done' });
  await write.complete(at(9), sprint1);

  // A second sprint without scope changes, except that one issue is deleted before its end.
  const secondDone = await write.createIssue(at(10), 'Пятая', 5);
  const secondOpen = await write.createIssue(at(10), 'Шестая', 3);
  const deleted = await write.createIssue(at(10), 'Седьмая', 2);
  const sprint2 = await write.createSprint(at(10), 'Спринт 2');
  for (const issue of [secondDone, secondOpen, deleted]) await write.move(at(11), issue, sprint2);
  await write.start(at(12), sprint2);
  await write.update(at(13), secondDone, { status: 'done' });
  await deleteIssue(anna, projectUrl(acme, takt), deleted, at(14));
  await write.complete(at(15), sprint2);

  const sprintUrl = `/o/${acme.slug}/p/TKT/sprints/1`;
  const page = await anna.openPage();
  await page.goto(sprintUrl);
  await expectOrdinaryReport(page);
  await expect(
    page.getByRole('region', { name: 'Изменения скоупа' }).getByRole('listitem'),
  ).toHaveCount(3);
  // A completed sprint is read only.
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await expect(page.getByText(/Осталось|Последний день|Срок вышел/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Готовность спринта' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Открыть доску' })).toHaveCount(0);

  // Reload, so that the lists are closed and the focus starts at the top of the page again.
  await page.reload();
  const removedRow = row(page, ROWS.removed);
  await expect(removedRow).toHaveAttribute('aria-expanded', 'false');
  await tabTo(page, removedRow);
  await page.keyboard.press('Enter');
  await expect(removedRow).toHaveAttribute('aria-expanded', 'true');
  const link = listOf(page, ROWS.removed).getByRole('link', { name: 'TKT-3', exact: true });
  await tabTo(page, link);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-3`);
  await expect(page.getByRole('dialog', { name: /TKT-3/ })).toBeVisible();

  const viewer = await gleb.openPage();
  await viewer.goto(sprintUrl);
  await expectOrdinaryReport(viewer);

  await page.goto(`/o/${acme.slug}/p/TKT/sprints/2`);
  const label = 'Убрано: 1 задача · 2 SP';
  await row(page, label).click();
  const gone = listOf(page, label);
  await expect(gone).toHaveCount(1);
  await expect(gone.getByText('TKT-7', { exact: true })).toBeVisible();
  await expect(gone.getByText('Седьмая', { exact: true })).toBeVisible();
  await expect(gone.getByText('Удалена', { exact: true })).toBeVisible();
  await expect(gone.getByRole('link')).toHaveCount(0);
});
