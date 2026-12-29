import type { Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type IssueSummary,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { completedSprint, history } from '../support/history';
import { tabTo } from '../support/keyboard';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { insertPulseSnapshots } from '../support/pulse-snapshots';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';
// Monday 4 January - Sunday 17 January. The year keeps the scheduler away from the chart.
const DATES = { startDate: '2049-01-04', endDate: '2049-01-17' };

/** 12:00 in Moscow on a day of January 2049, plus the given number of minutes. */
const january = (day: number, minutes = 0) =>
  new Date(Date.UTC(2049, 0, day, 9, minutes)).toISOString();

test.use({ now: '2049-01-18T09:00:00Z' });

const replay = (page: Page) => page.getByRole('region', { name: 'Sprint Replay', exact: true });
const part = (page: Page, name: string) => replay(page).getByRole('region', { name, exact: true });

async function setTimezone(account: Account, organization: OrganizationSummary) {
  const response = await account.api.patch(`${BACKEND_URL}/api/organizations/${organization.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), 'timezone was not set').toBe(true);
}

/** Puts new issues into a new «Спринт 1» and starts it on 4 January. */
async function startSprint1(
  write: ReturnType<typeof history>,
  issues: Array<{ title: string; storyPoints: number }>,
) {
  const created: IssueSummary[] = [];
  for (const { title, storyPoints } of issues) {
    created.push(await write.createIssue(january(4), title, storyPoints));
  }
  const sprintId = await write.createSprint(january(4), 'Спринт 1');
  for (const issue of created) await write.move(january(4), issue, sprintId);
  await write.start(january(4, 1), sprintId);
  return { sprintId, issues: created };
}

async function newProject(
  owner: Account,
  createOrganization: (account: Account, name: string) => Promise<OrganizationSummary>,
  createProject: (
    account: Account,
    organization: OrganizationSummary,
    project: { name: string; key: string },
  ) => Promise<ProjectSummary>,
) {
  const organization = await createOrganization(owner, 'Acme');
  await setTimezone(owner, organization);
  const project = await createProject(owner, organization, { name: 'Takt', key: 'TKT' });
  return { organization, project };
}

test('Anna sees the cardiogram of the completed sprint with its gap and the table of its days', async ({
  createAccount,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  const { organization: acme, project } = await newProject(anna, createOrganization, createProject);
  const write = history(anna, acme, project, DATES);
  // 27 of 40 SP are left on the completion day, which gives the final score of 76.
  const { sprintId, issues } = await startSprint1(
    write,
    [8, 5, 21, 5, 1].map((storyPoints) => ({ title: `Задача на ${storyPoints} SP`, storyPoints })),
  );
  for (const issue of issues.slice(0, 2)) {
    await write.update(january(11), issue, { status: 'done' });
  }
  await write.complete(january(11, 1), sprintId);
  // There is no snapshot of 7 January.
  await insertPulseSnapshots({ organizationId: acme.id, sprintId }, [
    { date: '2049-01-04', score: 100 },
    { date: '2049-01-05', score: 92 },
    { date: '2049-01-06', score: 84 },
    { date: '2049-01-08', score: 72 },
  ]);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
  const cardiogram = part(page, 'Кардиограмма');
  const chart = cardiogram.getByRole('img', {
    name: 'Кардиограмма: индекс по дням спринта, на финише 76 из 100',
    exact: true,
  });
  await expect(chart).toBeVisible();
  // The parts of the drawing have no accessible names. A unit of x is a working day.
  const points = chart.locator('[data-slot="cardiogram-point"]');
  await expect(points).toHaveCount(5);
  for (const [index, x] of ['0.5', '1.5', '2.5', '4.5', '5.5'].entries()) {
    await expect(points.nth(index)).toHaveAttribute('x1', x);
  }
  const lines = chart.locator('[data-slot="cardiogram-line"]');
  await expect(lines).toHaveCount(2);
  // The scale has all ten days, so the four days after the completion stay empty.
  await expect(
    chart.locator('svg').filter({ has: page.locator('[data-slot="cardiogram-point"]') }),
  ).toHaveAttribute('viewBox', '0 0 10 100');
  await expect(chart.locator('[data-slot="cardiogram-sweep"]')).toHaveCount(0);

  await cardiogram.getByRole('button', { name: 'Показать по дням' }).click();
  const table = cardiogram.getByRole('table', { name: 'Индекс по дням' });
  await expect(table.getByRole('row')).toHaveText([
    /^День\s*Индекс\s*Зона$/,
    /^4 янв\.\s*100\s*Ровный ритм$/,
    /^5 янв\.\s*92\s*Ровный ритм$/,
    /^6 янв\.\s*84\s*Ровный ритм$/,
    /^7 янв\.\s*нет данных\s*—$/,
    /^8 янв\.\s*72\s*Сбивка$/,
    /^11 янв\.\s*день завершения\s*76\s*Сбивка$/,
  ]);
  await expect(table).not.toContainText('сегодня');
});

test('Viewer Gleb reads the facts of the completed sprint above the board', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const { organization: acme, project } = await newProject(anna, createOrganization, createProject);
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  await joinOrganization(boris, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, project, {
    membershipId: await membershipIdOf(anna, acme, boris),
    role: 'member',
  });
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  const write = history(anna, acme, project, DATES);
  const {
    sprintId,
    issues: [login, api],
  } = await startSprint1(write, [
    { title: 'Форма входа', storyPoints: 5 },
    { title: 'Описать API', storyPoints: 5 },
  ]);
  // Blocked on 5, 6 and 7 January.
  await write.block(january(5), api!, 'Нужны ключи');
  await write.unblock(january(7), api!);
  // Six working days without a change up to the completion: 8 and 11-15 January.
  await write.update(january(7, 1), login!, { status: 'in_progress' });
  await write.update(january(8), api!, { status: 'done' });
  // Seven entries of the scope log: four additions and three removals.
  const extra: IssueSummary[] = [];
  for (const number of [1, 2, 3, 4]) {
    extra.push(await write.createIssue(january(11, number), `Добавка ${number}`));
    await write.move(january(11, number + 10), extra.at(-1)!, sprintId);
  }
  for (const [index, issue] of extra.slice(0, 3).entries()) {
    await write.move(january(12, index), issue, null);
  }
  await write.checkIn(january(13), sprintId, 5);
  await history(boris, acme, project, DATES).checkIn(january(13, 1), sprintId, 4);
  await write.checkIn(january(15), sprintId, 3);
  await write.complete(january(15, 60), sprintId);

  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
  const section = replay(page);
  const toggle = section.getByRole('button', { name: 'Sprint Replay', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(section.getByRole('heading', { level: 4 })).toHaveText([
    'Кардиограмма',
    'Уверенность по дням',
    'Застой',
    'Блокировки',
    'Изменения скоупа',
  ]);
  await expect(part(page, 'Кардиограмма').getByRole('img')).toHaveAccessibleName(
    /^Кардиограмма: индекс по дням спринта, на финише \d+ из 100$/,
  );
  const result = section.getByText('Коммит: 10 SP · Выполнено: 5 SP · 50%', { exact: true });
  await expect(result).toBeVisible();

  // All three columns of the board stand under the section.
  for (const name of ['Что было хорошо', 'Что мешало', 'Что попробуем']) {
    const column = page.getByRole('region', { name, exact: true });
    await expect(column).toBeVisible();
    const sectionBox = (await section.boundingBox())!;
    expect((await column.boundingBox())!.y).toBeGreaterThanOrEqual(
      sectionBox.y + sectionBox.height,
    );
  }

  await expect(
    section.getByRole('list', { name: 'Уверенность по дням' }).getByRole('listitem'),
  ).toHaveText([/^13 янв\.\s*4,5$/, /^14 янв\.\s*—\s*Нет чек-инов$/, /^15 янв\.\s*3,0$/]);

  const stalled = part(page, 'Застой');
  await expect(stalled.getByText('Рабочие дни подряд без смены статуса')).toBeVisible();
  await expect(stalled.getByRole('listitem')).toHaveText([
    new RegExp(`^${login!.key}\\s*Форма входа\\s*Застой 6 дн\\.$`),
  ]);
  await expect(stalled.getByRole('link', { name: login!.key, exact: true })).toBeVisible();
  const blocked = part(page, 'Блокировки');
  await expect(
    blocked.getByText('Рабочие дни, в которые задача была заблокирована хотя бы часть дня'),
  ).toBeVisible();
  await expect(blocked.getByRole('listitem')).toHaveText([
    new RegExp(`^${api!.key}\\s*Описать API\\s*3 дн\\.$`),
  ]);

  const log = part(page, 'Изменения скоупа');
  const entries = log.getByRole('listitem');
  // From the newest: three removals, then the additions.
  const newest = [extra[2], extra[1], extra[0], extra[3], extra[2]].map(
    (issue) => new RegExp(`^${issue!.key}`),
  );
  await expect(entries).toHaveText(newest);
  await log.getByRole('button', { name: 'Показать все: 7', exact: true }).click();
  await expect(entries).toHaveCount(7);
  await expect(log.getByRole('button', { name: 'Показать первые 5', exact: true })).toBeFocused();

  await section.getByRole('link', { name: 'Отчёт по спринту', exact: true }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/sprints/1`);
  await expect(page.getByRole('heading', { level: 2, name: 'Спринт 1' })).toBeVisible();

  await page.goBack();
  await blocked.getByRole('link', { name: api!.key, exact: true }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/${api!.key}`);
  await expect(page.getByRole('dialog')).toContainText('Описать API');
});

test('Anna sees what a sprint without check-ins, stuck issues, estimates and scope changes says', async ({
  createAccount,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  const { organization: acme, project } = await newProject(anna, createOrganization, createProject);
  await completedSprint(
    history(anna, acme, project, DATES),
    'Спринт 1',
    (hour) => january(5, hour),
    {
      done: [undefined],
    },
  );

  const page = await anna.openPage();
  // The completion always saves the final Pulse, so only the cardiogram of the answer is replaced.
  await page.route('**/sprints/1/retro/replay', async (route) => {
    const response = await route.fetch();
    const body = (await response.json()) as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, cardiogram: null } });
  });
  await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);

  const cardiogram = part(page, 'Кардиограмма');
  await expect(cardiogram.getByText('нет данных', { exact: true })).toBeVisible();
  await expect(cardiogram.getByRole('img')).toHaveCount(0);
  await expect(cardiogram.getByRole('button', { name: 'Показать по дням' })).toHaveCount(0);
  // The trend has no region of its own, so its text is the element next to its heading.
  await expect(
    replay(page)
      .getByRole('heading', { level: 4, name: 'Уверенность по дням' })
      .locator('xpath=following-sibling::*[1]'),
  ).toHaveText('нет данных');
  await expect(replay(page).getByText('Тренд появится после первого чек-ина')).toHaveCount(0);
  await expect(
    part(page, 'Застой').getByText('Ни одна задача не стояла в работе дольше 2 рабочих дней'),
  ).toBeVisible();
  await expect(part(page, 'Блокировки').getByText('Заблокированных задач не было')).toBeVisible();
  await expect(part(page, 'Изменения скоупа').getByText('Скоуп не менялся')).toBeVisible();
  await expect(
    replay(page).getByText('Коммит: 0 SP · Выполнено: 0 SP · —', { exact: true }),
  ).toBeVisible();
});

/** The names that a screen reader gets from the page, read from the tree of Chromium. */
async function screenReaderNames(page: Page) {
  const session = await page.context().newCDPSession(page);
  const { nodes } = await session.send('Accessibility.getFullAXTree');
  await session.detach();
  return nodes.filter((node) => !node.ignored).map((node) => String(node.name?.value ?? ''));
}

/** Opens the retro of a new project with a completed «Спринт 1» as its owner. */
async function openRetroOfAnna(
  createAccount: (name?: string) => Promise<Account>,
  createOrganization: (account: Account, name: string) => Promise<OrganizationSummary>,
  createProject: Parameters<typeof newProject>[2],
) {
  const anna = await createAccount('Анна');
  const { organization, project } = await newProject(anna, createOrganization, createProject);
  await completedSprint(
    history(anna, organization, project, DATES),
    'Спринт 1',
    (hour) => january(5, hour),
    { done: [3] },
  );
  const page = await anna.openPage();
  return { page, path: `/o/${organization.slug}/p/TKT/sprints/1/retro` };
}

const newCardField = (page: Page, column: string) =>
  page.getByRole('textbox', { name: `Новая карточка: ${column}` });

async function addCard(page: Page, column: string, text: string) {
  await newCardField(page, column).fill(text);
  await newCardField(page, column).press('Control+Enter');
  await expect(
    page.getByRole('region', { name: column, exact: true }).getByRole('listitem'),
  ).toContainText([text]);
}

for (const width of [768, 1280]) {
  test(`Anna collapses the section from the keyboard at ${width}px, and a reload opens it`, async ({
    createAccount,
    createOrganization,
    createProject,
  }) => {
    const { page, path } = await openRetroOfAnna(createAccount, createOrganization, createProject);
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);

    const section = replay(page);
    const toggle = section.getByRole('button', { name: 'Sprint Replay', exact: true });
    const report = section.getByRole('link', { name: 'Отчёт по спринту', exact: true });
    await expect(report).toBeVisible();
    await expect(section.getByRole('img')).toBeVisible();
    await expect.poll(() => screenReaderNames(page)).toContain('Отчёт по спринту');

    await tabTo(page, toggle);
    await page.keyboard.press('Enter');

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // The content is collapsed to nothing, so only the heading is left of the section.
    await expect
      .poll(async () => (await section.boundingBox())!.height)
      .toBeLessThan((await toggle.boundingBox())!.height + 60);
    await expect(toggle).toBeFocused();
    await expect(section.locator('[inert]')).toContainText('Отчёт по спринту');
    const names = await screenReaderNames(page);
    expect(names).not.toContain('Отчёт по спринту');
    expect(names).not.toContain('Кардиограмма');

    // Tab goes past the hidden content straight to the board.
    await page.keyboard.press('Tab');
    await expect(newCardField(page, 'Что было хорошо')).toBeFocused();
    await addCard(page, 'Что мешало', 'Долгие сборки');

    await page.reload();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(report).toBeVisible();
  });
}

test('Anna uses the board while the facts fail to load, and loads them with a retry', async ({
  createAccount,
  createOrganization,
  createProject,
}) => {
  const { page, path } = await openRetroOfAnna(createAccount, createOrganization, createProject);
  const replayRequest = '**/sprints/1/retro/replay';
  await page.route(replayRequest, (route) =>
    route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR', message: 'Internal error' } }),
  );
  await page.goto(path);

  const section = replay(page);
  const failure = section.getByRole('alert');
  // The page repeats a failed request a few times before it shows the message.
  await expect(failure).toContainText('Не удалось загрузить факты о спринте', { timeout: 15_000 });
  await expect(
    section.getByText('Коммит: 3 SP · Выполнено: 3 SP · 100%', { exact: true }),
  ).toBeVisible();
  await expect(part(page, 'Изменения скоупа').getByText('Скоуп не менялся')).toBeVisible();
  const facts = ['Кардиограмма', 'Уверенность по дням', 'Застой', 'Блокировки'];
  for (const name of facts) {
    await expect(section.getByRole('heading', { level: 4, name })).toHaveCount(0);
  }
  await addCard(page, 'Что мешало', 'Долгие сборки');

  await page.unroute(replayRequest);
  await failure.getByRole('button', { name: 'Повторить' }).click();

  for (const name of facts) {
    await expect(section.getByRole('heading', { level: 4, name })).toBeVisible();
  }
  await expect(failure).toHaveCount(0);
});
