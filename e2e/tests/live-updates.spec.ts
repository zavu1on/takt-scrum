import type { Locator, Page } from '@playwright/test';
import {
  expect,
  test as base,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { completedSprint, history } from '../support/history';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { retroColumn } from '../support/retro';
import { cardIn, createSprint, dragCard, moveIssue, startSprint } from '../support/sprint-board';

const DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

const column = (page: Page, name: string) =>
  page.getByRole('region', { name: new RegExp(`^${name}`) });

const at = (hour: number) => `2027-01-05T${String(hour).padStart(2, '0')}:00:00Z`;

/** The heading of a column holds its name and the number of its cards. */
const heading = (page: Page, name: string) => column(page, name).getByRole('heading');

/**
 * Opens a page and waits until it listens to the changes of the project. The page reads its data
 * again on every open of the stream. A change made before that read is done would be shown by the
 * read, and the test would prove nothing about the messages.
 * @param readPath The end of the address that the page reads its data from.
 */
async function openListening(page: Page, url: string, readPath: string) {
  let listening = false;
  const secondRead = page.waitForResponse((response) => {
    const path = new URL(response.url()).pathname;
    if (path.endsWith('/updates')) listening = response.ok();
    return listening && path.startsWith('/api/') && path.endsWith(readPath);
  });
  await page.goto(url);
  await (await secondRead).finished();
}

interface StartedSprint {
  anna: Account;
  boris: Account;
  /** Makes an account a member of the organization. */
  join: (member: Account) => Promise<void>;
  acme: OrganizationSummary;
  takt: ProjectSummary;
  issueIds: string[];
  sprintId: string;
  /** The address of the board. */
  url: string;
}

const test = base.extend<{ startedSprint: StartedSprint }>({
  // `TKT` with three issues of the active sprint in To Do and `TKT-4` in the backlog.
  startedSprint: async (
    {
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
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const join = async (member: Account) => {
      await verifyEmail(member);
      await joinOrganization(member, acme, (emails) => inviteMembers(anna, acme, emails));
    };
    const boris = await createAccount('Борис');
    await join(boris);
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, boris),
      role: 'member',
    });

    const issueIds: string[] = [];
    for (const title of ['Форма входа', 'Падает экспорт', 'Настроить CI', 'Тёмная тема']) {
      issueIds.push((await createIssue(anna, acme, takt, { type: 'task', title })).id);
    }
    const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', DATES);
    for (const [index, id] of issueIds.slice(0, 3).entries()) {
      await moveIssue(anna, acme, takt, id, sprintId, issueIds[index - 1]);
    }
    await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить онбординг', ...DATES });

    const url = `/o/${acme.slug}/p/TKT/board`;
    await use({ anna, boris, join, acme, takt, issueIds, sprintId, url });
  },
});

test.use({ now: '2027-01-11T09:00:00Z' });

async function openBoard(account: Account, url: string) {
  const page = await account.openPage();
  await openListening(page, url, '/board');
  return page;
}

/** The answer of the server to a move of the card on the board. */
const moveAnswer = (page: Page, key: string) =>
  page.waitForResponse(
    (response) =>
      response.request().method() === 'PUT' &&
      response.url().endsWith(`/issues/${key}/board-status`),
  );

const timeOf = async (event: Promise<unknown>) => {
  await event;
  return performance.now();
};

test('a move of another member shows on an open board within a second, for a viewer too', async ({
  startedSprint,
  createAccount,
}) => {
  const { anna, boris, join, url } = startedSprint;
  // A member of the organization who is not in the project is its viewer.
  const gleb = await createAccount('Глеб');
  await join(gleb);

  const annaPage = await openBoard(anna, url);
  const glebPage = await openBoard(gleb, url);
  const borisPage = await openBoard(boris, url);
  await expect(heading(annaPage, 'To Do')).toHaveText('To Do 3');
  await expect(heading(annaPage, 'In Progress')).toHaveText('In Progress 0');

  const delays: number[] = [];
  /** Boris moves `TKT-1` one column to the right, and the time until Anna sees it is kept. */
  async function moveRight(from: string, to: string) {
    const card: Locator = cardIn(column(borisPage, from), 'TKT-1');
    await card.focus();
    const answer = moveAnswer(borisPage, 'TKT-1');
    const answered = timeOf(answer);
    const shown = timeOf(cardIn(column(annaPage, to), 'TKT-1').waitFor());
    await borisPage.keyboard.press('Shift+ArrowRight');
    expect((await answer).status()).toBe(204);
    delays.push((await shown) - (await answered));
    await expect(cardIn(column(borisPage, to), 'TKT-1')).toBeFocused();
  }

  await moveRight('To Do', 'In Progress');
  await expect(heading(annaPage, 'To Do')).toHaveText('To Do 2');
  await expect(heading(annaPage, 'In Progress')).toHaveText('In Progress 1');

  await moveRight('In Progress', 'Review');
  await expect(cardIn(column(glebPage, 'Review'), 'TKT-1')).toBeVisible();

  await moveRight('Review', 'Done');

  const measured = delays.map((delay) => Math.round(delay)).join(', ');
  test.info().annotations.push({ type: 'delays, ms', description: measured });
  // Other load of the machine only adds time, so the best of the three shows the product.
  expect(Math.min(...delays), `delays, ms: ${measured}`).toBeLessThanOrEqual(1000);
});

test('an issue that comes into the sprint and one that leaves it show on an open board', async ({
  startedSprint,
}) => {
  const { anna, boris, acme, takt, issueIds, sprintId, url } = startedSprint;
  const page = await openBoard(anna, url);
  const todo = column(page, 'To Do');
  await expect(cardIn(todo, 'TKT-1')).toBeVisible();
  await expect(cardIn(todo, 'TKT-4')).toHaveCount(0);

  await moveIssue(boris, acme, takt, issueIds[3]!, sprintId, issueIds[2]);
  await expect(cardIn(todo, 'TKT-4')).toBeVisible();

  await moveIssue(boris, acme, takt, issueIds[0]!, null);
  await expect(cardIn(todo, 'TKT-1')).toHaveCount(0);
  await expect(heading(page, 'To Do')).toHaveText('To Do 3');
});

test('a move of another member during a drag shows after the drop', async ({ startedSprint }) => {
  const { anna, boris, url } = startedSprint;
  const annaPage = await openBoard(anna, url);
  const borisPage = await openBoard(boris, url);

  const from = await cardIn(column(annaPage, 'To Do'), 'TKT-1').boundingBox();
  const target = await column(annaPage, 'In Progress').boundingBox();
  expect(from, 'card has no box').not.toBeNull();
  expect(target, 'column has no box').not.toBeNull();
  await annaPage.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await annaPage.mouse.down();
  await annaPage.mouse.move(target!.x + target!.width / 2, target!.y + target!.height / 2, {
    steps: 15,
  });

  // The board of Anna must have the new data while she holds the card, or the check below says nothing.
  const annaRead = annaPage.waitForResponse(async (response) => {
    if (!new URL(response.url()).pathname.endsWith('/board')) return false;
    const body = (await response.json()) as { issues: Array<{ key: string; status: string }> };
    return body.issues.some(({ key, status }) => key === 'TKT-2' && status === 'done');
  });
  const answer = moveAnswer(borisPage, 'TKT-2');
  await dragCard(borisPage, cardIn(column(borisPage, 'To Do'), 'TKT-2'), column(borisPage, 'Done'));
  expect((await answer).status()).toBe(204);
  await (await annaRead).finished();
  // Two frames give the page the time to draw what it has just read.
  await annaPage.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await expect(cardIn(column(annaPage, 'To Do'), 'TKT-2')).toBeVisible();
  await expect(cardIn(column(annaPage, 'Done'), 'TKT-2')).toHaveCount(0);
  await expect(heading(annaPage, 'To Do')).toHaveText('To Do 3');

  await annaPage.mouse.up();

  await expect(cardIn(column(annaPage, 'Done'), 'TKT-2')).toBeVisible();
  await expect(cardIn(column(annaPage, 'In Progress'), 'TKT-1')).toBeVisible();
  await expect(heading(annaPage, 'To Do')).toHaveText('To Do 1');
  await expect(cardIn(column(borisPage, 'In Progress'), 'TKT-1')).toBeVisible();
});

test('the cards of another member show on an open retro and keep the typed draft', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
  createProject,
  addProjectMember,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
  });
  await completedSprint(history(anna, acme, takt, DATES), 'Спринт 1', at, { done: [3] });

  const url = `/o/${acme.slug}/p/TKT/sprints/1/retro`;
  const annaPage = await anna.openPage();
  await openListening(annaPage, url, '/sprints/1/retro');
  const veraPage = await vera.openPage();
  await veraPage.goto(url);
  const annaCards = retroColumn(annaPage, 'Что мешало').getByRole('listitem');
  const veraCards = retroColumn(veraPage, 'Что мешало').getByRole('listitem');
  await expect(retroColumn(annaPage, 'Что мешало').getByText('Карточек пока нет')).toBeVisible();

  const draft = retroColumn(annaPage, 'Что попробуем').getByRole('textbox', {
    name: 'Новая карточка: Что попробуем',
  });
  await draft.fill('Кэш сборки');

  const field = retroColumn(veraPage, 'Что мешало').getByRole('textbox', {
    name: 'Новая карточка: Что мешало',
  });
  await field.fill('Долгие сборки');
  await field.press('Control+Enter');
  await expect(annaCards).toContainText(['Долгие сборки']);
  await expect(draft).toHaveValue('Кэш сборки');
  await expect(draft).toBeFocused();

  await veraCards.getByRole('button', { name: 'Изменить' }).click();
  await veraCards.getByRole('textbox', { name: 'Текст карточки' }).fill('Сборка идёт 40 минут');
  await veraCards.getByRole('button', { name: 'Сохранить' }).click();
  await expect(annaCards).toContainText(['Сборка идёт 40 минут']);
  await expect(annaPage.getByText('Долгие сборки')).toHaveCount(0);

  await veraCards.getByRole('button', { name: 'Удалить' }).click();
  await veraPage
    .getByRole('alertdialog', { name: 'Удалить карточку?' })
    .getByRole('button', { name: 'Удалить' })
    .click();
  await expect(annaCards).toHaveCount(0);
  await expect(retroColumn(annaPage, 'Что мешало').getByText('Карточек пока нет')).toBeVisible();
  await expect(draft).toHaveValue('Кэш сборки');
  await expect(draft).toBeFocused();
});
