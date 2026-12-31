import type { Locator, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { expect, test } from '../fixtures';
import { completedSprint, history } from '../support/history';
import { waitForInvitation } from '../support/mailpit';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { addRetroCard, RETRO_COLUMN_NAMES, retroColumn } from '../support/retro';
import { createSprint, moveIssue, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';

const WIDTHS = [390, 768, 1280];
const GUEST_PAGES = ['/login', '/signup', '/forgot'];
const USER_PAGES = ['/onboarding', '/me/profile', '/me/appearance', '/me/security', '/me/account'];

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** No horizontal scroll inside an element that scrolls on its own, such as a dialog. */
async function expectNoInnerHorizontalScroll(container: Locator) {
  const overflow = await container.evaluate((root) =>
    Math.max(
      ...[root, ...root.querySelectorAll('*')]
        .filter(
          (element) =>
            element === root || ['auto', 'scroll'].includes(getComputedStyle(element).overflowX),
        )
        .map((element) => element.scrollWidth - element.clientWidth),
    ),
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** The element rests inside the window. Waits, because dialogs and popovers zoom in. */
async function expectInsideWidth(locator: Locator, width: number) {
  await expect
    .poll(async () => {
      const box = await locator.boundingBox();
      return box !== null && box.x >= 0 && box.x + box.width <= width;
    })
    .toBe(true);
}

/** The content of the element is not wider than the element, so nothing of it is cut off. */
async function expectNoClippedContent(locator: Locator) {
  const overflow = await locator.evaluate((element) => element.scrollWidth - element.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const width of WIDTHS) {
  test(`guest pages do not scroll horizontally at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of GUEST_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });

  test(`onboarding and organization lists do not scroll horizontally at ${width}px`, async ({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    await createProject(anna, acme, { name: 'Takt', key: 'TKT' });

    const annaPage = await anna.openPage();
    await annaPage.setViewportSize({ width, height: 800 });
    for (const path of [
      '/onboarding/new',
      `/onboarding/new/${acme.slug}/colleagues`,
      `/onboarding/new/${acme.slug}/project`,
      `/o/${acme.slug}`,
      `/o/${acme.slug}/projects`,
    ]) {
      await annaPage.goto(path);
      await expect(annaPage.getByRole('main')).toBeVisible();
      await expectNoHorizontalScroll(annaPage);
    }
  });

  test(`invitation pages do not scroll horizontally at ${width}px`, async ({
    page,
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const inviteeEmail = `vera-${randomUUID()}@example.com`;
    await inviteMembers(anna, acme, [inviteeEmail]);
    const { link } = await waitForInvitation(inviteeEmail, 'Анна', 'Acme');
    const { pathname: invitePath } = new URL(link);

    const annaPage = await anna.openPage();
    await annaPage.setViewportSize({ width, height: 800 });
    await annaPage.goto(`/o/${acme.slug}/settings/invitations`);
    await expect(annaPage.getByRole('main')).toBeVisible();
    const invitations = annaPage.getByRole('list', { name: 'Отправленные приглашения' });
    const invitationsTable = annaPage.getByRole('table', { name: 'Отправленные приглашения' });
    // Invitations switch to cards below 1024px.
    if (width < 1024) {
      await expect(invitations.getByText(inviteeEmail)).toBeVisible();
      await expect(invitations.getByText('Участник', { exact: true })).toBeVisible();
      await expect(invitationsTable).toBeHidden();
    } else {
      await expect(invitationsTable).toBeVisible();
      await expect(invitations).toBeHidden();
    }
    await expectNoHorizontalScroll(annaPage);

    await annaPage.goto(invitePath);
    await expect(annaPage.getByRole('main')).toBeVisible();
    await expectNoHorizontalScroll(annaPage);

    // The invitation page also opens to a guest.
    await page.setViewportSize({ width, height: 800 });
    await page.goto(invitePath);
    await expect(page.getByRole('heading', { name: 'Анна приглашает вас в Acme' })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test(`member lists and settings do not scroll horizontally at ${width}px`, async ({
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

    const annaPage = await anna.openPage();
    await annaPage.setViewportSize({ width, height: 800 });
    await annaPage.goto(`/o/${acme.slug}/settings/general`);
    await expect(annaPage.getByRole('main')).toBeVisible();
    await expectNoHorizontalScroll(annaPage);

    // Members switch to cards below 768px.
    await annaPage.goto(`/o/${acme.slug}/settings/members`);
    await expect(annaPage.getByRole('main')).toBeVisible();
    const members = annaPage.getByRole('list', { name: 'Участники организации' });
    const membersTable = annaPage.getByRole('table', { name: 'Участники организации' });
    if (width === 390) {
      const card = members.getByRole('listitem').filter({ hasText: anna.user.email });
      await expect(card.getByText('Анна')).toBeVisible();
      await expect(card.getByText('Владелец')).toBeVisible();
      await expect(membersTable).toBeHidden();
    } else {
      await expect(membersTable).toBeVisible();
      await expect(members).toBeHidden();
    }
    await expectNoHorizontalScroll(annaPage);

    await annaPage.goto(`/o/${acme.slug}/p/${takt.key}/settings`);
    await expect(annaPage.getByRole('main')).toBeVisible();
    const projectMembers = annaPage.getByRole('list', { name: 'Участники проекта' });
    const projectMembersTable = annaPage.getByRole('table', { name: 'Участники проекта' });
    if (width === 390) {
      const veraCard = projectMembers.getByRole('listitem').filter({ hasText: vera.user.email });
      await expect(veraCard.getByText('Вера')).toBeVisible();
      await expect(veraCard.getByRole('combobox', { name: 'Роль: Вера', exact: true })).toHaveText(
        'Member',
      );
      await expect(veraCard.getByRole('button', { name: 'Убрать из проекта: Вера' })).toBeVisible();
      await expect(projectMembersTable).toBeHidden();
    } else if (width === 768) {
      await expect(projectMembersTable).toBeVisible();
      await expect(projectMembers).toBeHidden();
    }
    await expectNoHorizontalScroll(annaPage);
  });

  test(`empty home and a lone member do not scroll horizontally at ${width}px`, async ({
    createAccount,
    verifyEmail,
    createOrganization,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');

    const annaPage = await anna.openPage();
    await annaPage.setViewportSize({ width, height: 800 });
    await annaPage.goto(`/o/${acme.slug}`);
    const main = annaPage.getByRole('main');
    for (const name of ['Создать проект', 'Загрузить пример']) {
      const button = main.getByRole('button', { name });
      await expect(button).toBeVisible();
      await expectInsideWidth(button, width);
      await expectNoClippedContent(button);
    }
    await expectNoHorizontalScroll(annaPage);

    await annaPage.goto(`/o/${acme.slug}/settings/members`);
    // Members switch to cards below 768px.
    const member =
      width < 768
        ? main.getByRole('list', { name: 'Участники организации' }).getByRole('listitem')
        : main.getByRole('row').filter({ hasText: anna.user.email });
    await expect(member).toHaveCount(1);
    await expect(member.getByText('Анна', { exact: true })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Пригласите команду' })).toBeVisible();
    const invite = main.getByRole('link', { name: 'Пригласить коллег' });
    await expect(invite).toBeVisible();
    await expectInsideWidth(invite, width);
    await expectNoHorizontalScroll(annaPage);
  });

  test(`backlog with long titles does not scroll horizontally at ${width}px`, async ({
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
    const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
    await createIssue(anna, acme, takt, { type: 'story', title: longTitle, storyPoints: 8 });
    await createIssue(anna, acme, takt, { type: 'bug', title: 'Короткая задача' });

    const annaPage = await anna.openPage();
    await annaPage.setViewportSize({ width, height: 800 });
    await annaPage.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
    await expect(annaPage.getByRole('main')).toBeVisible();
    const rows = annaPage.getByRole('list', { name: 'Бэклог' }).getByRole('listitem');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toBeVisible();
    await expect(rows.last()).toBeVisible();
    await expect(rows.first()).toContainText(longTitle);
    await expectNoHorizontalScroll(annaPage);
  });

  test(`backlog with sprint names without spaces does not scroll horizontally at ${width}px`, async ({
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
    // The longest names of a sprint, without a place to break them.
    const activeName = 'сверхдлинное'.repeat(6).slice(0, 64);
    const plannedName = 'достопримечательность'.repeat(4).slice(0, 64);
    const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
    const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
    const activeId = await createSprint(anna, acme, takt, activeName, dates);
    await moveIssue(anna, acme, takt, issue.id, activeId);
    await startSprint(anna, acme, takt, activeId, { goal: 'Запустить', ...dates });
    await createSprint(anna, acme, takt, plannedName, dates);

    const page = await anna.openPage();
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
    for (const name of [activeName, plannedName]) {
      const sprint = page.getByRole('region', { name: new RegExp(`^${name} `) });
      const title = sprint.getByRole('heading').getByText(name, { exact: true });
      await title.scrollIntoViewIfNeeded();
      await expectInsideWidth(title, width);
      await expectNoClippedContent(title);
    }
    // The button is disabled while another sprint is active, and the reason stands next to it.
    const planned = page.getByRole('region', { name: new RegExp(`^${plannedName} `) });
    const start = planned.getByRole('button', { name: 'Начать спринт' });
    const reason = planned.getByText('В проекте уже идёт спринт', { exact: true });
    await expect(start).toBeDisabled();
    for (const part of [start, reason]) {
      await part.scrollIntoViewIfNeeded();
      await expectInsideWidth(part, width);
      await expectNoClippedContent(part);
    }
    await expectNoHorizontalScroll(page);
  });

  test(`active sprint pages do not scroll horizontally at ${width}px`, async ({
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
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    // The backlog page shows these under the sprint.
    const backlogTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
    await createIssue(anna, acme, takt, { type: 'story', title: backlogTitle, storyPoints: 8 });
    await createIssue(anna, acme, takt, { type: 'bug', title: 'Короткая задача' });
    const assignedTitle = `Назначенная задача ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
    const assigned = await createIssue(anna, acme, takt, { type: 'task', title: assignedTitle });
    const projectMembersResponse = await anna.api.get(
      `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/members`,
    );
    const annaMember = (
      (await projectMembersResponse.json()) as Array<{ userId: string; name: string }>
    ).find((member) => member.name === 'Анна');
    expect(annaMember, 'Anna is not a project member').toBeDefined();
    await updateIssue(anna, acme, takt, assigned.key, { assigneeId: annaMember!.userId });
    const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
    const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
    await moveIssue(anna, acme, takt, assigned.id, sprintId);
    const longGoal = `Цель ${'сверхдлинная'.repeat(12)} без пробелов в конце`;
    await startSprint(anna, acme, takt, sprintId, { goal: longGoal, ...dates });

    const annaPage = await anna.openPage();
    await annaPage.setViewportSize({ width, height: 800 });
    await annaPage.goto(`/o/${acme.slug}`);
    const myIssues = annaPage.getByRole('region', { name: 'Мои задачи' });
    await expect(myIssues.getByRole('listitem')).toContainText(assignedTitle);
    const sprints = annaPage.getByRole('region', { name: 'Активные спринты' });
    await expect(sprints.getByText(longGoal)).toBeVisible();
    await expectNoHorizontalScroll(annaPage);

    await annaPage.goto(`/o/${acme.slug}/p/${takt.key}/backlog`);
    await expect(annaPage.getByText(longGoal)).toBeVisible();
    await expectNoHorizontalScroll(annaPage);

    await annaPage.goto(`/o/${acme.slug}/p/${takt.key}/board`);
    await expect(annaPage.getByText(longGoal)).toBeVisible();
    await expectNoHorizontalScroll(annaPage);
  });

  test(`signed-in pages do not scroll horizontally at ${width}px`, async ({
    signedInPage: { page },
  }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const path of USER_PAGES) {
      await page.goto(path);
      await expect(page.getByRole('main')).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
  });
}

for (const width of WIDTHS) {
  test(`issue card with a long description fits the window at ${width}px`, async ({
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
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const issue = await createIssue(anna, acme, takt, { type: 'story', title: 'Карточка' });
    const paragraph = (text: string) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
    });
    await updateIssue(anna, acme, takt, issue.key, {
      description: {
        type: 'doc',
        content: [
          paragraph(`Длинное слово ${'сверхдлинное'.repeat(30)} в конце`),
          ...Array.from({ length: 40 }, (_, index) =>
            paragraph(`Абзац ${index + 1} ${'текст описания '.repeat(12)}`),
          ),
        ],
      },
    });

    const page = await anna.openPage();
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/o/${acme.slug}/p/${takt.key}/issues/${issue.key}`);
    const card = page.getByRole('dialog');
    await expect(card).toBeVisible();
    await expect(card.getByText('Длинное слово')).toBeVisible();

    // The panel slides in, so wait until it rests at the right edge.
    await expect
      .poll(async () => {
        const box = await card.boundingBox();
        return box && [Math.round(box.x + box.width), Math.round(box.width)];
      })
      .toEqual([width, width < 768 ? width : 560]);
    if (width >= 768) {
      await expect(
        page.getByRole('list', { name: 'Бэклог' }).getByRole('listitem').first(),
      ).toBeVisible();
    }
    await expectNoHorizontalScroll(page);
  });
}

for (const width of WIDTHS) {
  test(`header and notification center fit the window at ${width}px`, async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
    addProjectMember,
    createIssue,
    updateIssue,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const vera = await createAccount('Вера');
    await verifyEmail(vera);
    await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
    const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
    const issue = await createIssue(anna, acme, takt, { type: 'task', title: longTitle });
    await addProjectMember(anna, acme, takt, {
      membershipId: await membershipIdOf(anna, acme, vera),
      role: 'member',
    });
    const members = await anna.api.get(
      `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/members`,
    );
    const veraMember = ((await members.json()) as Array<{ userId: string; name: string }>).find(
      (member) => member.name === 'Вера',
    );
    expect(veraMember, 'Vera is not a project member').toBeDefined();
    await updateIssue(anna, acme, takt, issue.key, { assigneeId: veraMember!.userId });
    const gleb = await createAccount('Глеб');
    await verifyEmail(gleb);
    const longName = `Beta${'сверхдлинная'.repeat(5)}`;
    const beta = await createOrganization(gleb, longName);
    await inviteMembers(gleb, beta, [vera.user.email]);

    const page = await vera.openPage();
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/o/${acme.slug}`);
    const bell = page.getByRole('banner').getByRole('button', { name: 'Уведомления: 2' });
    await expect(bell).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalScroll(page);

    await bell.click();
    const center = page.getByRole('dialog', { name: 'Уведомления' });
    await expect(center.getByText(longTitle)).toBeVisible();
    await expect(
      center.getByRole('link', { name: `Глеб приглашает вас в ${longName}` }),
    ).toBeVisible();
    // The center zooms in, so wait until it rests inside the window.
    await expect
      .poll(async () => {
        const box = await center.boundingBox();
        return box !== null && box.x >= 0 && box.x + box.width <= width;
      })
      .toBe(true);
    // The list scrolls inside the center, so its overflow never reaches the width of the page.
    await expectNoInnerHorizontalScroll(center);
    await expectNoHorizontalScroll(page);
  });
}

test.describe('on a working day', () => {
  // Monday, 10:00 in Moscow.
  test.use({ now: '2027-01-11T07:00:00Z' });

  for (const width of WIDTHS) {
    test(`check-in button, form and answers fit the window at ${width}px`, async ({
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
      const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
      const issue = await createIssue(anna, acme, takt, { type: 'task', title: longTitle });
      const issueName = `${issue.key} ${longTitle}`;
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}`);
      const button = page.getByRole('button', { name: 'Чек-ин: TKT, Спринт 1' });
      await expect(button).toBeInViewport();
      await expectNoHorizontalScroll(page);

      await button.click();
      const dialog = page.getByRole('dialog', { name: 'Чек-ин' });
      const longWord = 'сверхдлинное'.repeat(30);
      await dialog.getByRole('textbox', { name: 'Что сделал' }).fill(longWord);
      await dialog.getByRole('textbox', { name: 'Что планирую' }).fill(longWord);
      await dialog.getByRole('textbox', { name: 'Блокеры' }).fill(longWord);
      await dialog.getByRole('radio', { name: '4 из 5' }).check();
      await expectInsideWidth(dialog, width);
      await expectNoInnerHorizontalScroll(dialog);
      await expectNoHorizontalScroll(page);

      await dialog.getByRole('combobox', { name: 'Заблокированные задачи' }).click();
      const list = page.getByRole('listbox', { name: 'Заблокированные задачи' });
      const option = list.getByRole('option', { name: issueName });
      // The popover is the only dialog in the accessibility tree while it is open.
      const popover = page.getByRole('dialog').filter({ has: list });
      await expectInsideWidth(popover, width);
      await expect(option).toBeInViewport({ ratio: 1 });
      await expectNoClippedContent(option);
      await expectNoInnerHorizontalScroll(popover);
      await expectNoHorizontalScroll(page);
      await option.click();
      await page.keyboard.press('Escape');
      await expect(list).toHaveCount(0);

      const remove = dialog.getByRole('button', { name: `Убрать ${issue.key}` });
      await remove.scrollIntoViewIfNeeded();
      await expect(remove).toBeInViewport({ ratio: 1 });
      await expectNoInnerHorizontalScroll(dialog);
      await expectNoHorizontalScroll(page);

      const submit = dialog.getByRole('button', { name: 'Отправить' });
      await submit.scrollIntoViewIfNeeded();
      await expect(submit).toBeInViewport({ ratio: 1 });
      await submit.click();
      const confirmation = page.getByRole('alertdialog', { name: 'Заблокировать задачи?' });
      await expect(confirmation.getByRole('listitem')).toHaveText([issueName]);
      await expectInsideWidth(confirmation, width);
      await expectNoInnerHorizontalScroll(confirmation);
      await expectNoClippedContent(confirmation);
      await expectNoHorizontalScroll(page);
      const confirm = confirmation.getByRole('button', { name: 'Заблокировать и отправить' });
      await confirm.scrollIntoViewIfNeeded();
      await expect(confirm).toBeInViewport({ ratio: 1 });
      await confirm.click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      // The confirmation hides the form from the role query, so the check above does not wait for the POST.
      await expect(page.getByText('Чек-ин пройден')).toBeVisible();

      await page.goto(`/o/${acme.slug}/p/${takt.key}/sprints/1`);
      const answers = page.getByRole('region', { name: 'Мой чек-ин' });
      await expect(answers.getByText(longWord)).toHaveCount(3);
      const link = answers.getByRole('link', { name: issueName });
      await link.scrollIntoViewIfNeeded();
      await expectInsideWidth(link, width);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`team digest with open answers fits the window at ${width}px`, async ({
      createAccount,
      verifyEmail,
      createOrganization,
      inviteMembers,
      createProject,
      addProjectMember,
      createIssue,
    }) => {
      // The longest name that sign-up accepts, without a place to break it.
      const authorName = 'Константинопольская'.repeat(4).slice(0, 64);
      const missingName = 'Достопримечательность'.repeat(4).slice(0, 64);
      const anna = await createAccount(authorName);
      await verifyEmail(anna);
      const acme = await createOrganization(anna, 'Acme');
      const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
      const vera = await createAccount(missingName);
      await verifyEmail(vera);
      await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
      await addProjectMember(anna, acme, takt, {
        membershipId: await membershipIdOf(anna, acme, vera),
        role: 'member',
      });
      const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
      const issue = await createIssue(anna, acme, takt, { type: 'task', title: longTitle });
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });

      const longWord = 'сверхдлинное'.repeat(30);
      const checkIns = `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/sprints/${sprintId}/check-ins`;
      // Friday for the trend, then today with blockers and an issue.
      for (const [at, linkedIssueIds] of [
        ['2027-01-08T09:00:00Z', []],
        ['2027-01-11T07:00:00Z', [issue.id]],
      ] as const) {
        const sent = await anna.api.post(checkIns, {
          headers: { Origin: 'http://localhost:3000', 'X-Takt-Now': at },
          data: {
            doneText: longWord,
            planText: longWord,
            blockersText: longWord,
            confidence: 4,
            linkedIssueIds,
          },
        });
        expect(sent.status(), 'check-in was not sent').toBe(201);
      }

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const digest = page.getByRole('region', { name: 'Дайджест команды' });
      const row = digest.getByRole('button', { name: new RegExp(`^${authorName} `) });
      await expect(row).toHaveAccessibleName(/Есть блокеры/);
      await row.click();
      await expect(digest.getByRole('definition').getByText(longWord)).toHaveCount(3);
      const missing = digest
        .getByRole('list', { name: 'Ещё не прошли' })
        .getByText(missingName, { exact: true });
      const trend = digest.getByRole('list', { name: 'Уверенность по дням' }).getByRole('listitem');
      await expect(trend).toHaveText([/^8 янв\.\s*4,0$/, /^11 янв\.\s*4,0$/]);

      const link = digest.getByRole('link', { name: `${issue.key} ${longTitle}` });
      for (const part of [
        row,
        row.getByText('Есть блокеры'),
        link,
        missing,
        trend.first(),
        trend.last(),
      ]) {
        await part.scrollIntoViewIfNeeded();
        await expectInsideWidth(part, width);
      }
      // Nothing inside the section is wider than it, even where the page would not scroll.
      await expectNoClippedContent(digest);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`sprint pulse fits the window at ${width}px`, async ({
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
      const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
      const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
      const blocked = await createIssue(anna, acme, takt, { type: 'task', title: longTitle });
      await moveIssue(anna, acme, takt, blocked.id, sprintId, issue.id);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });
      // The first issue is done and the second one is stuck, so only the flow lowers the score to 76.
      await updateIssue(anna, acme, takt, issue.key, { status: 'done' });
      await updateIssue(anna, acme, takt, blocked.key, { status: 'in_progress' });
      const block = await anna.api.put(
        `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/issues/${blocked.key}/blocker`,
        {
          headers: { Origin: 'http://localhost:3000' },
          data: { reason: 'Жду доступ к серверу', blockingIssueId: null },
        },
      );
      expect(block.status(), 'issue was not blocked').toBe(200);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const pulse = page.getByRole('region', { name: 'Пульс спринта' });
      const score = pulse
        .getByRole('paragraph')
        .filter({ hasText: /^(\d+ из 100|Ровный ритм|Сбивка|Аритмия)$/ });
      await expect(score).toHaveText(['76 из 100', 'Сбивка']);
      for (const part of await score.all()) {
        await expect(part).toBeInViewport({ ratio: 1 });
      }

      await pulse.getByRole('button', { name: 'Как считается пульс?' }).click();
      const link = pulse
        .getByRole('list', { name: 'Причины снижения' })
        .getByRole('link', { name: `${blocked.key} ${longTitle}` });
      await pulse.getByRole('button', { name: 'Показать по дням' }).click();
      const days = pulse.getByRole('table', { name: 'Индекс по дням' });
      // The header row and the six working days from 4 to 11 January.
      await expect(days.getByRole('row')).toHaveCount(7);
      const breakdown = pulse
        .getByRole('table')
        .filter({ has: page.getByRole('row', { name: /^Темп / }) });
      // The name row and the five components.
      await expect(breakdown.getByRole('row')).toHaveCount(6);
      const chart = pulse.getByRole('img', {
        name: 'Кардиограмма: индекс по дням спринта, сегодня 76 из 100',
      });
      for (const part of [
        chart,
        link,
        ...(await days.getByRole('row').all()),
        ...(await breakdown.getByRole('row').all()),
      ]) {
        await part.scrollIntoViewIfNeeded();
        await expectInsideWidth(part, width);
      }
      await expectNoClippedContent(chart);
      await expectInsideWidth(pulse, width);
      await expectNoClippedContent(pulse);
      // The card hides what overflows it, and a table would scroll on its own.
      await expectNoClippedContent(pulse.locator('[data-slot="card"]'));
      await expectNoInnerHorizontalScroll(pulse);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`pulse on the board, home, completion and history fits the window at ${width}px`, async ({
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
      const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
      const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
      const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
      const blocked = await createIssue(anna, acme, takt, { type: 'task', title: longTitle });
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await moveIssue(anna, acme, takt, blocked.id, sprintId, issue.id);
      const longGoal = `Цель ${'сверхдлинная'.repeat(12)} без пробелов в конце`;
      await startSprint(anna, acme, takt, sprintId, { goal: longGoal, ...dates });
      // The first issue is done and the second one is stuck, so the score is 76.
      await updateIssue(anna, acme, takt, issue.key, { status: 'done' });
      await updateIssue(anna, acme, takt, blocked.key, { status: 'in_progress' });
      const block = await anna.api.put(
        `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/issues/${blocked.key}/blocker`,
        {
          headers: { Origin: 'http://localhost:3000' },
          data: { reason: 'Жду доступ к серверу', blockingIssueId: null },
        },
      );
      expect(block.status(), 'issue was not blocked').toBe(200);
      const pulseLine = 'Пульс: 76 из 100 · Сбивка';

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}`);
      const card = page.getByRole('region', { name: 'Активные спринты' }).getByRole('listitem');
      const cardPulse = card.getByText(pulseLine, { exact: true });
      await cardPulse.scrollIntoViewIfNeeded();
      await expectInsideWidth(cardPulse, width);
      await expectNoClippedContent(cardPulse);
      await expectInsideWidth(card, width);
      await expectNoHorizontalScroll(page);

      await page.goto(`/o/${acme.slug}/p/TKT/board`);
      const widget = page.getByRole('link', {
        name: 'Пульс спринта: 76 из 100, Сбивка',
        exact: true,
      });
      const complete = page.getByRole('button', { name: 'Завершить спринт' });
      for (const part of [widget, complete]) {
        await expect(part).toBeInViewport({ ratio: 1 });
        await expectInsideWidth(part, width);
        await expectNoClippedContent(part);
      }
      await expectNoHorizontalScroll(page);

      await complete.click();
      const dialog = page.getByRole('dialog', { name: 'Завершить «Спринт 1»' });
      const summaryPulse = dialog.getByText(pulseLine, { exact: true });
      await summaryPulse.scrollIntoViewIfNeeded();
      await expectInsideWidth(dialog, width);
      await expectInsideWidth(summaryPulse, width);
      await expectNoClippedContent(summaryPulse);
      await expectNoInnerHorizontalScroll(dialog);
      await expectNoHorizontalScroll(page);
      await dialog.getByRole('button', { name: 'Завершить спринт' }).click();
      await expect(dialog).toBeHidden();

      await page.goto(`/o/${acme.slug}/p/TKT/sprints`);
      const row = page.getByRole('list', { name: 'История спринтов' }).getByRole('listitem');
      const rowPulse = row.getByText(pulseLine, { exact: true });
      await rowPulse.scrollIntoViewIfNeeded();
      await expectInsideWidth(rowPulse, width);
      await expectNoClippedContent(rowPulse);
      await expectInsideWidth(row, width);
      await expectNoClippedContent(row);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`reports with the project tabs fit the window at ${width}px`, async ({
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
      const issue = await createIssue(anna, acme, takt, {
        type: 'task',
        title: 'Форма входа',
        storyPoints: 5,
      });
      const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
      const added = await createIssue(anna, acme, takt, {
        type: 'task',
        title: longTitle,
        storyPoints: 8,
      });
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });
      // Added after the start, so the chart has a diamond and the scope list has the long title.
      await moveIssue(anna, acme, takt, added.id, sprintId, issue.id);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/reports`);
      const burndown = page.getByRole('region', { name: 'Burndown', exact: true });
      const chart = burndown.getByRole('img', { name: /^Burndown «Спринт 1»/ });
      await expect(chart).toBeVisible();
      await burndown.getByRole('button', { name: 'Показать по дням' }).click();
      const rows = burndown.getByRole('table', { name: 'Burndown по дням' }).getByRole('row');
      // The header row, the start row and the eight days from 4 to 11 January.
      await expect(rows).toHaveCount(10);
      const entry = page
        .getByRole('region', { name: 'Изменения скоупа' })
        .getByRole('listitem')
        .filter({ hasText: longTitle });
      await expect(entry).toBeVisible();

      const tabs = page.getByRole('navigation', { name: 'Разделы проекта' });
      for (const name of ['Бэклог', 'Доска', 'Спринт', 'Отчёты', 'Настройки']) {
        const tab = tabs.getByRole('link', { name, exact: true });
        await expect(tab).toBeInViewport({ ratio: 1 });
        await expectInsideWidth(tab, width);
      }
      for (const part of [chart, ...(await rows.all()), entry]) {
        await part.scrollIntoViewIfNeeded();
        await expectInsideWidth(part, width);
      }
      await expectNoClippedContent(chart);
      await expectNoClippedContent(entry);
      await expectNoClippedContent(burndown);
      // A table would scroll on its own.
      await expectNoInnerHorizontalScroll(burndown);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`burndown of the sprint page fits the window at ${width}px`, async ({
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
      const issue = await createIssue(anna, acme, takt, {
        type: 'task',
        title: 'Форма входа',
        storyPoints: 5,
      });
      const added = await createIssue(anna, acme, takt, {
        type: 'task',
        title: 'Выход из аккаунта',
        storyPoints: 8,
      });
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });
      // Added after the start, so the chart has a diamond.
      await moveIssue(anna, acme, takt, added.id, sprintId, issue.id);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const burndown = page.getByRole('region', { name: 'Burndown', exact: true });
      const line = burndown.getByText(
        'Сегодня осталось 13 SP, по идеальной линии на конец дня 2 SP',
        { exact: true },
      );
      const chart = burndown.getByRole('img', { name: /^Burndown «Спринт 1»/ });
      const diamond = chart.locator('[data-slot="burndown-diamond"]');
      const link = burndown.getByRole('link', { name: 'Полный burndown', exact: true });
      for (const part of [line, chart, diamond, link]) {
        await expect(part).toBeVisible();
        await part.scrollIntoViewIfNeeded();
        await expectInsideWidth(part, width);
      }
      for (const part of [line, chart, link, burndown]) await expectNoClippedContent(part);
      await expectNoInnerHorizontalScroll(burndown);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`velocity report, sprint history and the backlog velocity fit the window at ${width}px`, async ({
      createAccount,
      verifyEmail,
      createOrganization,
      createProject,
    }) => {
      const anna = await createAccount('Анна');
      await verifyEmail(anna);
      const acme = await createOrganization(anna, 'Acme');
      const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
      const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
      const write = history(anna, acme, takt, dates);
      // The longest name of a sprint, without a place to break it.
      const longName = 'сверхдлинное'.repeat(6).slice(0, 64);
      const names = [longName, 'Спринт 2', 'Спринт 3', 'Спринт 4', 'Спринт 5', 'Спринт 6'];
      for (const [index, name] of names.entries()) {
        // Five issues of 21 SP give values of 105 SP.
        await completedSprint(
          write,
          name,
          (hour) => `2027-01-0${index + 4}T${String(hour - 3).padStart(2, '0')}:00:00Z`,
          { done: [21, 21, 21, 21, 21] },
        );
      }
      const plannedName = 'достопримечательность'.repeat(4).slice(0, 64);
      await write.createSprint('2027-01-10T07:00:00Z', plannedName);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/reports/velocity`);
      const section = page.getByRole('region', { name: 'Velocity', exact: true });
      const chart = section.getByRole('img', { name: /^Средняя velocity за 6 спринтов: 105 SP/ });
      await expect(chart).toBeVisible();
      const values = chart.getByText('105', { exact: true });
      // Twelve columns and the top of the scale.
      await expect(values).toHaveCount(13);
      const rows = section.getByRole('table', { name: 'Velocity по спринтам' }).getByRole('row');
      // The header row and the six sprints.
      await expect(rows).toHaveCount(7);
      await expect(rows.nth(1)).toContainText(longName);

      const tabs = page.getByRole('navigation', { name: 'Виды отчётов' }).getByRole('link');
      await expect(tabs).toHaveText(['Burndown', 'Velocity', 'Спринты']);
      for (const tab of await tabs.all()) {
        await expect(tab).toBeInViewport({ ratio: 1 });
        await expectInsideWidth(tab, width);
      }
      for (const part of [chart, ...(await values.all()), ...(await rows.all())]) {
        await part.scrollIntoViewIfNeeded();
        await expectInsideWidth(part, width);
      }
      await expectNoClippedContent(chart);
      await expectNoClippedContent(section);
      // A table would scroll on its own.
      await expectNoInnerHorizontalScroll(section);
      await expectNoHorizontalScroll(page);

      await page.goto(`/o/${acme.slug}/p/TKT/sprints`);
      const historyList = page.getByRole('list', { name: 'История спринтов' });
      const historyRows = historyList.getByRole('listitem');
      await expect(historyRows).toHaveCount(6);
      await expect(historyRows.last()).toContainText(longName);
      await expect(tabs).toHaveText(['Burndown', 'Velocity', 'Спринты']);
      for (const tab of await tabs.all()) {
        await expect(tab).toBeInViewport({ ratio: 1 });
        await expectInsideWidth(tab, width);
      }
      const projectTabs = page.getByRole('navigation', { name: 'Разделы проекта' });
      for (const name of ['Бэклог', 'Доска', 'Спринт', 'Отчёты', 'Настройки']) {
        const tab = projectTabs.getByRole('link', { name, exact: true });
        await expect(tab).toBeInViewport({ ratio: 1 });
        await expectInsideWidth(tab, width);
      }
      for (const row of await historyRows.all()) {
        await row.scrollIntoViewIfNeeded();
        await expectInsideWidth(row, width);
        await expectNoClippedContent(row);
        const link = await row.getByRole('link').boundingBox();
        expect(link!.height).toBeGreaterThanOrEqual(44);
      }
      await expectNoHorizontalScroll(page);

      await page.goto(`/o/${acme.slug}/p/TKT/backlog`);
      const sprint = page.getByRole('region', { name: new RegExp(`^${plannedName} `) });
      const velocity = sprint.getByText('Velocity за 3 спринта: 105 SP', { exact: true });
      await velocity.scrollIntoViewIfNeeded();
      await expectInsideWidth(velocity, width);
      await expectNoClippedContent(velocity);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`sprint report with open lists fits the window at ${width}px`, async ({
      createAccount,
      verifyEmail,
      createOrganization,
      createProject,
    }) => {
      const anna = await createAccount('Анна');
      await verifyEmail(anna);
      const acme = await createOrganization(anna, 'Acme');
      const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
      const write = history(anna, acme, takt, { startDate: '2027-01-04', endDate: '2027-01-17' });
      const at = (hour: number) => `2027-01-05T${String(hour).padStart(2, '0')}:00:00Z`;
      // A title without a place to break it, for the issue that is carried over.
      const longTitle = 'сверхдлинное'.repeat(12);
      const done = await write.createIssue(at(1), 'Первая', 5);
      const carried = await write.createIssue(at(1), longTitle, 3);
      const removed = await write.createIssue(at(1), 'Третья', 2);
      const sprintId = await write.createSprint(at(1), 'Спринт 1');
      for (const issue of [done, carried, removed]) await write.move(at(2), issue, sprintId);
      await write.start(at(3), sprintId);
      // With the added issue, the new estimate and the removed one, every number has a list.
      const added = await write.createIssue(at(4), 'Четвёртая', 3);
      await write.move(at(5), added, sprintId);
      await write.update(at(6), carried, { storyPoints: 5 });
      await write.move(at(7), removed, null);
      await write.update(at(8), done, { status: 'done' });
      await write.complete(at(9), sprintId);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const report = page.getByRole('region', { name: 'Отчёт по спринту' });
      const rows = report.getByRole('button');
      await expect(rows).toHaveCount(6);
      for (const row of await rows.all()) {
        await row.click();
        await expect(row).toHaveAttribute('aria-expanded', 'true');
      }
      const carriedOver = report.getByRole('list', {
        name: 'Перенесено: 2 задачи · 8 SP',
        exact: true,
      });
      const item = carriedOver.getByRole('listitem').filter({ hasText: longTitle });
      const numbers = [
        ...(await report.getByRole('heading', { level: 4 }).all()),
        ...(await rows.all()),
      ];
      for (const part of [
        ...numbers,
        item.getByText(longTitle, { exact: true }),
        item.getByText('5 SP', { exact: true }),
      ]) {
        await part.scrollIntoViewIfNeeded();
        await expectInsideWidth(part, width);
        await expectNoClippedContent(part);
      }
      await expectNoClippedContent(report);
      await expectNoInnerHorizontalScroll(report);
      await expectNoHorizontalScroll(page);
    });
  }

  for (const width of WIDTHS) {
    test(`retro block and retro board fit the window at ${width}px`, async ({
      createAccount,
      createOrganization,
      createProject,
    }) => {
      const anna = await createAccount('Анна');
      const acme = await createOrganization(anna, 'Acme');
      const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
      const write = history(anna, acme, takt, { startDate: '2027-01-04', endDate: '2027-01-17' });
      await completedSprint(
        write,
        'Спринт 1',
        (hour) => `2027-01-05T${String(hour).padStart(2, '0')}:00:00Z`,
        { done: [3] },
      );
      // The longest card, without a place to break it.
      const longText = 'сверхдлинное'.repeat(42).slice(0, 500);
      await addRetroCard(anna, acme, takt, 1, 'went_wrong', longText);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
      const block = page.getByRole('region', { name: 'Ретро', exact: true });
      const open = block.getByRole('link', { name: 'Открыть ретро' });
      await open.scrollIntoViewIfNeeded();
      await expectInsideWidth(open, width);
      await expectNoClippedContent(block);
      await expectNoHorizontalScroll(page);

      await open.click();
      const text = page.getByText(longText, { exact: true });
      await expect(text).toBeVisible();
      await text.scrollIntoViewIfNeeded();
      await expectInsideWidth(text, width);
      await expectNoClippedContent(text);

      const next = retroColumn(page, 'Что попробуем');
      const field = next.getByRole('textbox', { name: 'Новая карточка: Что попробуем' });
      await field.fill('Кэш сборки');
      await next.getByRole('button', { name: 'Добавить' }).click();
      await expect(next.getByRole('listitem')).toContainText(['Кэш сборки']);

      for (const name of RETRO_COLUMN_NAMES) {
        const column = retroColumn(page, name);
        for (const part of [
          column.getByRole('textbox'),
          column.getByRole('button', { name: 'Добавить' }),
        ]) {
          await part.scrollIntoViewIfNeeded();
          await expectInsideWidth(part, width);
        }
        await expectNoClippedContent(column);
      }
      const boxes = await Promise.all(
        RETRO_COLUMN_NAMES.map(async (name) => (await retroColumn(page, name).boundingBox())!),
      );
      // The columns stand in one row from 1024px, and one under another below it.
      for (let index = 1; index < boxes.length; index += 1) {
        const previous = boxes[index - 1]!;
        const column = boxes[index]!;
        if (width >= 1024) {
          expect(column.y).toBe(previous.y);
          expect(column.x).toBeGreaterThanOrEqual(previous.x + previous.width);
        } else {
          expect(column.x).toBe(previous.x);
          expect(column.y).toBeGreaterThanOrEqual(previous.y + previous.height);
        }
      }
      await expectNoHorizontalScroll(page);
    });
  }
});

test.describe('on a day when an issue is stuck', () => {
  // Tuesday, 10:00 in Moscow.
  test.use({ now: '2049-02-23T07:00:00Z' });

  for (const width of WIDTHS) {
    test(`board card with the blocked and aging marks fits the window at ${width}px`, async ({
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
      const origin = { Origin: 'http://localhost:3000' };
      const projectUrl = `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT`;
      await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
      const longTitle = 'сверхдлинное'.repeat(12);
      const issue = await createIssue(anna, acme, takt, {
        type: 'task',
        title: longTitle,
        storyPoints: 8,
      });
      const dates = { startDate: '2049-02-15', endDate: '2049-02-28' };
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });
      const members = await anna.api.get(`${projectUrl}/members`);
      const annaMember = ((await members.json()) as Array<{ userId: string; name: string }>).find(
        (member) => member.name === 'Анна',
      );
      expect(annaMember, 'Anna is not a project member').toBeDefined();
      const assigned = await anna.api.patch(`${projectUrl}/issues/${issue.key}`, {
        headers: origin,
        data: { assigneeId: annaMember!.userId },
      });
      expect(assigned.status(), 'issue was not assigned').toBe(200);
      // In work since Tuesday the 16th, so it has stood for five working days.
      const started = await anna.api.patch(`${projectUrl}/issues/${issue.key}`, {
        headers: { ...origin, 'X-Takt-Now': '2049-02-16T09:00:00Z' },
        data: { status: 'in_progress' },
      });
      expect(started.status(), 'status was not changed').toBe(200);
      const block = await anna.api.put(`${projectUrl}/issues/${issue.key}/blocker`, {
        headers: origin,
        data: { reason: 'Жду доступ к серверу', blockingIssueId: null },
      });
      expect(block.status(), 'issue was not blocked').toBe(200);

      const page = await anna.openPage();
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/o/${acme.slug}/p/TKT/board`);
      const card = page.getByRole('button', { name: new RegExp(issue.key) });
      await expect(card).toContainText(longTitle);
      await expect(card.getByLabel('Оценка: 8')).toBeVisible();
      await expect(card.getByRole('img', { name: 'Анна' })).toBeVisible();
      await card.scrollIntoViewIfNeeded();
      await expectInsideWidth(card, width);
      for (const text of ['Заблокировано', 'Застой 5 дн.']) {
        const mark = card.getByText(text, { exact: true });
        await expect(mark).toBeInViewport({ ratio: 1 });
        await expectNoClippedContent(mark);
        const [markBox, cardBox] = [await mark.boundingBox(), await card.boundingBox()];
        expect(markBox!.x).toBeGreaterThanOrEqual(cardBox!.x);
        expect(markBox!.y).toBeGreaterThanOrEqual(cardBox!.y);
        expect(markBox!.x + markBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width);
        expect(markBox!.y + markBox!.height).toBeLessThanOrEqual(cardBox!.y + cardBox!.height);
      }
      await expectNoHorizontalScroll(page);
    });
  }
});

for (const width of WIDTHS) {
  test(`sprint replay with a long issue title fits the window at ${width}px`, async ({
    createAccount,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const write = history(anna, acme, takt, { startDate: '2027-01-04', endDate: '2027-01-17' });
    const [monday, friday] = ['2027-01-04T09:00:00Z', '2027-01-08T09:00:00Z'];
    const longTitle = 'сверхдлинное'.repeat(17).slice(0, 200);
    const issue = await write.createIssue(monday, longTitle, 5);
    const sprintId = await write.createSprint(monday, 'Спринт 1');
    await write.move(monday, issue, sprintId);
    await write.start(monday, sprintId);
    // In work and blocked up to the completion, so the issue stands in both lists.
    await write.update(monday, issue, { status: 'in_progress' });
    await write.block(monday, issue, 'Нужны ключи');
    await write.complete(friday, sprintId);

    const page = await anna.openPage();
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1/retro`);
    const section = page.getByRole('region', { name: 'Sprint Replay', exact: true });
    const stalled = section.getByRole('region', { name: 'Застой', exact: true });
    const blocked = section.getByRole('region', { name: 'Блокировки', exact: true });
    for (const list of [stalled, blocked]) {
      const title = list.getByText(longTitle, { exact: true });
      await title.scrollIntoViewIfNeeded();
      await expectInsideWidth(title, width);
      await expectNoClippedContent(title);
      await expectNoClippedContent(list);
    }
    const chart = section.getByRole('img');
    await chart.scrollIntoViewIfNeeded();
    await expectInsideWidth(chart, width);
    await expectNoClippedContent(chart);
    const [first, second] = [(await stalled.boundingBox())!, (await blocked.boundingBox())!];
    // The lists stand in one row from 1024px, and one under another below it.
    if (width >= 1024) {
      expect(second.y).toBe(first.y);
      expect(second.x).toBeGreaterThanOrEqual(first.x + first.width);
    } else {
      expect(second.x).toBe(first.x);
      expect(second.y).toBeGreaterThanOrEqual(first.y + first.height);
    }
    await expectNoHorizontalScroll(page);

    const toggle = section.getByRole('button', { name: 'Sprint Replay', exact: true });
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Only the padding of the card and the gap of the page stay between the heading and the board.
    await expect
      .poll(async () => {
        const heading = (await toggle.boundingBox())!;
        const column = (await retroColumn(page, 'Что было хорошо').boundingBox())!;
        return column.y - (heading.y + heading.height);
      })
      .toBeLessThanOrEqual(64);
    await expectNoHorizontalScroll(page);
  });
}

test.describe('in a sprint of a whole year', () => {
  // Monday, 10:00 in Moscow. It is the second week of the sprint.
  test.use({ now: '2049-01-11T07:00:00Z' });

  test('the lonely point of the cardiogram is at least 4px wide on a phone', async ({
    createAccount,
    createOrganization,
    createProject,
    createIssue,
  }) => {
    const anna = await createAccount('Анна');
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Форма входа' });
    // 52 weeks from Monday to Friday give 260 working days.
    const dates = { startDate: '2049-01-04', endDate: '2049-12-31' };
    const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
    await moveIssue(anna, acme, takt, issue.id, sprintId);
    await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });

    const page = await anna.openPage();
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`/o/${acme.slug}/p/TKT/sprints/1`);
    const chart = page
      .getByRole('region', { name: 'Пульс спринта' })
      .getByRole('img', { name: /^Кардиограмма/ });
    await expect(chart).toBeVisible();
    await expect(
      chart.locator('svg').filter({ has: page.locator('[data-slot="cardiogram-point"]') }),
    ).toHaveAttribute('viewBox', '0 0 260 100');
    // Only today has a score, so the point has no neighbors.
    const point = chart.locator('[data-slot="cardiogram-point"]');
    await expect(point).toHaveCount(1);
    // The point is a line of no length with round ends, and its stroke does not scale with the
    // drawing. So the computed width of the stroke is the diameter on the screen.
    const diameter = await point.evaluate((element) => getComputedStyle(element).strokeWidth);
    expect(diameter).toMatch(/px$/);
    expect(Number.parseFloat(diameter)).toBeGreaterThanOrEqual(4);
  });
});

for (const width of WIDTHS) {
  test(`hotkey cheat sheet and project choice fit the window at ${width}px`, async ({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const longName = `Takt${'сверхдлинный'.repeat(5)}`.slice(0, 60);
    await createProject(anna, acme, { name: longName, key: 'TKT' });

    const height = 800;
    const page = await anna.openPage();
    await page.setViewportSize({ width, height });
    await page.goto(`/o/${acme.slug}`);
    await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();

    await page.getByRole('banner').getByRole('button', { name: 'Анна' }).click();
    await page.getByRole('menuitem', { name: 'Горячие клавиши' }).click();
    const sheet = page.getByRole('dialog', { name: 'Горячие клавиши' });
    await expect(sheet).toBeVisible();
    await expectInsideWidth(sheet, width);
    const box = await sheet.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    // The list of keys is longer than the window, so the dialog scrolls inside itself.
    expect(
      await sheet.evaluate((element) => element.scrollHeight - element.clientHeight),
    ).toBeGreaterThan(0);
    const lastRow = sheet.getByRole('listitem').last();
    await expect(lastRow).not.toBeInViewport();
    await lastRow.scrollIntoViewIfNeeded();
    await expect(lastRow).toBeInViewport({ ratio: 1 });
    await expectNoInnerHorizontalScroll(sheet);
    await expectNoHorizontalScroll(page);

    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await page.keyboard.press('n');
    const choice = page.getByRole('dialog', { name: 'Выберите проект' });
    const option = choice.getByRole('option', { name: /TKT/ });
    await expect(option).toBeVisible();
    await expectInsideWidth(choice, width);
    await expectInsideWidth(option, width);
    await expectNoInnerHorizontalScroll(choice);
    await expectNoHorizontalScroll(page);
  });
}

for (const width of WIDTHS) {
  test(`command palette with long names fits the window at ${width}px`, async ({
    createAccount,
    verifyEmail,
    createOrganization,
    createProject,
    createIssue,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    await createOrganization(anna, `Beta${'сверхдлинная'.repeat(5)}`);
    const longName = `Takt${'сверхдлинный'.repeat(5)}`.slice(0, 60);
    const takt = await createProject(anna, acme, { name: longName, key: 'TKT' });
    const longTitle = `Очень длинное название задачи ${'сверхдлинное'.repeat(12)} без пробелов в конце`;
    await createIssue(anna, acme, takt, { type: 'bug', title: longTitle });

    const height = 800;
    const page = await anna.openPage();
    await page.setViewportSize({ width, height });
    await page.goto(`/o/${acme.slug}`);
    await expect(page.getByRole('heading', { name: 'Acme' })).toBeVisible();
    const button = page.getByRole('banner').getByRole('button', { name: 'Командная палитра' });
    await expect(button).toBeInViewport({ ratio: 1 });
    // The hint with the keys shows from 1024px.
    await expect(button.getByText('Ctrl K')).toBeVisible({ visible: width >= 1024 });
    await expectNoHorizontalScroll(page);

    await button.click();
    const palette = page.getByRole('dialog', { name: 'Командная палитра' });
    const expectPaletteFits = async () => {
      await expectInsideWidth(palette, width);
      const box = await palette.boundingBox();
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      await expectNoInnerHorizontalScroll(palette);
      await expectNoHorizontalScroll(page);
    };
    await expect(palette.getByRole('option', { name: /TKT/ })).toBeVisible();
    await expect(palette.getByRole('option', { name: /^Beta/ })).toBeAttached();
    await expectPaletteFits();

    await palette.getByRole('combobox').fill('название');
    await expect(palette.getByRole('option', { name: /^TKT-1 / })).toBeVisible();
    await expectPaletteFits();
  });
}

test('the header keeps the search field next to the palette button on a wide screen', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');

  const page = await anna.openPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/o/${acme.slug}/projects`);
  const header = page.getByRole('banner');
  await expect(header.getByRole('combobox', { name: 'Поиск задач' })).toBeVisible();
  await expect(header.getByRole('button', { name: 'Командная палитра' })).toContainText('Ctrl K');
});

test('new project dialog fits a phone and keeps the Create button visible', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');

  const page = await anna.openPage();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/o/${acme.slug}/projects`);
  await page.getByRole('button', { name: 'Создать проект' }).first().click();

  const dialog = page.getByRole('dialog', { name: 'Новый проект' });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await expect(dialog.getByLabel('Название')).toBeInViewport();
  await expect(dialog.getByLabel('Ключ')).toBeInViewport();
  await expect(dialog.getByRole('button', { name: 'Создать', exact: true })).toBeInViewport();
  await expectNoHorizontalScroll(page);
});

test('sign-in shows the brand panel on a wide screen', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/login');

  await expect(page.getByText('Ритм вашей команды')).toBeVisible();
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('sign-in hides the brand panel on a phone and fits the form', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/login');

  await expect(page.getByText('Ритм вашей команды')).toBeHidden();
  const logo = page.getByRole('img', { name: 'Takt' });
  await expect(logo).toBeVisible();
  const email = page.getByLabel('Email');
  await expect(email).toBeVisible();
  const logoBox = await logo.boundingBox();
  const formBox = await page.getByRole('main').boundingBox();
  expect(logoBox!.y + logoBox!.height).toBeLessThanOrEqual(formBox!.y);
  const box = await email.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  await expectNoHorizontalScroll(page);
});
