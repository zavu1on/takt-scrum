import type { Locator, Page } from '@playwright/test';
import {
  expect,
  test,
  type Account,
  type OrganizationSummary,
  type ProjectSummary,
} from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, projectUrl, startSprint } from '../support/sprint-board';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';
const HEADERS = { Origin: APP_ORIGIN };

const bell = (page: Page) => page.getByRole('banner').getByRole('button', { name: /^Уведомления/ });
const center = (page: Page) => page.getByRole('dialog', { name: 'Уведомления' });
const rowsOf = (where: Locator) =>
  where.getByRole('list', { name: 'Список уведомлений' }).getByRole('listitem');

async function expectUnreadCount(page: Page, count: number) {
  await expect(bell(page)).toHaveAccessibleName(
    count > 0 ? `Уведомления: ${count}` : 'Уведомления',
  );
  // The text of the button is the badge.
  await expect(bell(page)).toHaveText(count > 0 ? String(count) : '');
}

async function userIdOf(
  account: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  name: string,
) {
  const response = await account.api.get(`${projectUrl(organization, project)}/members`);
  const members = (await response.json()) as Array<{ userId: string; name: string }>;
  const found = members.find((member) => member.name === name);
  expect(found, `${name} is not a project member`).toBeDefined();
  return found!.userId;
}

/** A rich text document with a text, which may start with a mention of a user. */
function commentBody(text: string, mention?: { id: string; label: string }) {
  const content = [
    ...(mention ? [{ type: 'mention', attrs: mention }] : []),
    { type: 'text', text: ` ${text}` },
  ];
  return { type: 'doc', content: [{ type: 'paragraph', content }] };
}

async function addComment(
  author: Account,
  organization: OrganizationSummary,
  project: ProjectSummary,
  issueKey: string,
  body: ReturnType<typeof commentBody>,
) {
  const response = await author.api.post(
    `${projectUrl(organization, project)}/issues/${issueKey}/comments`,
    { headers: HEADERS, data: { body } },
  );
  expect(response.status(), 'comment was not created').toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test('Vera gets the events of Anna as notifications and opens the issue from one of them', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  addProjectMember,
  inviteMembers,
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
  const veraId = await userIdOf(anna, acme, takt, 'Вера');

  // TKT-1 is in progress on the board before Vera gets it, so this status change tells her nothing.
  const issue = await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
  const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
  await moveIssue(anna, acme, takt, issue.id, sprintId);
  await startSprint(anna, acme, takt, sprintId, { goal: 'Настроить сборку', ...dates });
  await updateIssue(anna, acme, takt, issue.key, { status: 'in_progress' });

  await updateIssue(anna, acme, takt, issue.key, { assigneeId: veraId });
  await addComment(anna, acme, takt, issue.key, commentBody('Начни с линтера'));
  await addComment(
    anna,
    acme,
    takt,
    issue.key,
    commentBody('посмотри логи', { id: veraId, label: 'Вера' }),
  );
  const moved = await anna.api.put(`${projectUrl(acme, takt)}/issues/${issue.key}/board-status`, {
    headers: HEADERS,
    data: { status: 'done' },
  });
  expect(moved.status(), 'issue was not moved on the board').toBe(204);

  // Vera's own actions on her own issue must not notify her.
  const own = await createIssue(anna, acme, takt, { type: 'task', title: 'Своя задача' });
  await updateIssue(vera, acme, takt, own.key, { assigneeId: veraId });
  await updateIssue(vera, acme, takt, own.key, { status: 'todo' });
  await addComment(
    vera,
    acme,
    takt,
    own.key,
    commentBody('напоминание себе', { id: veraId, label: 'Вера' }),
  );

  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expectUnreadCount(page, 4);

  await bell(page).click();
  const rows = rowsOf(center(page));
  // Newest first.
  await expect(rows).toContainText([
    'Анна меняет статус: In Progress → Done',
    'Анна упоминает вас в комментарии',
    'Анна комментирует вашу задачу',
    'Анна назначает вам задачу',
  ]);
  await expect(rows).toHaveCount(4);
  for (const row of await rows.all()) {
    await expect(row).toContainText('TKT-1');
    await expect(row).toContainText('Настроить CI');
    await expect(row.getByRole('time')).toBeVisible();
  }

  // Opening and closing the center marks nothing, also after a new load.
  await page.keyboard.press('Escape');
  await expect(center(page)).toBeHidden();
  await expectUnreadCount(page, 4);
  await page.reload();
  await expectUnreadCount(page, 4);

  await bell(page).click();
  const marked = page.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().endsWith('/read'),
  );
  await rowsOf(center(page))
    .filter({ hasText: 'Анна назначает вам задачу' })
    .getByRole('link')
    .click();
  expect((await marked).status()).toBe(204);
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog', { name: /Настроить CI/ });
  await expect(card).toBeVisible();
  await expect(center(page)).toBeHidden();
  // The issue card is modal and hides the header from the accessibility tree.
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
  await expectUnreadCount(page, 3);

  await page.goto('/me/profile');
  await expect(page.getByLabel('Имя')).toHaveValue('Вера');
  await expect(page.getByRole('banner').getByRole('button', { name: 'Вера' })).toBeVisible();
  await expect(bell(page)).toHaveCount(0);

  const annaPage = await anna.openPage();
  await annaPage.goto(`/o/${acme.slug}`);
  await bell(annaPage).click();
  await expect(center(annaPage).getByText('Уведомлений пока нет')).toBeVisible();
  await expectUnreadCount(annaPage, 0);
});

test('Vera sees a mention added by an edit and marks notifications read in the center', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  addProjectMember,
  inviteMembers,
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
  const veraId = await userIdOf(anna, acme, takt, 'Вера');
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Описать релиз' });
  await updateIssue(anna, acme, takt, 'TKT-2', { assigneeId: veraId });
  const commentId = await addComment(anna, acme, takt, 'TKT-1', commentBody('Нужен ревьюер'));

  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expectUnreadCount(page, 1);

  const edited = await anna.api.patch(
    `${projectUrl(acme, takt)}/issues/TKT-1/comments/${commentId}`,
    {
      headers: HEADERS,
      data: { body: commentBody('нужен ревьюер', { id: veraId, label: 'Вера' }) },
    },
  );
  expect(edited.status(), 'comment was not edited').toBe(200);

  // The page polls once a minute, so only opening the center can bring the mention in time.
  await bell(page).click();
  const rows = rowsOf(center(page));
  await expect(rows).toContainText([
    'Анна упоминает вас в комментарии',
    'Анна назначает вам задачу',
  ]);
  await expectUnreadCount(page, 2);
  const mention = rows.filter({ hasText: 'Анна упоминает вас в комментарии' });
  const assignment = rows.filter({ hasText: 'Анна назначает вам задачу' });

  const marked = page.waitForResponse(
    (response) => response.request().method() === 'PUT' && response.url().endsWith('/read'),
  );
  await mention.getByRole('button', { name: 'Отметить прочитанным' }).click();
  expect((await marked).status()).toBe(204);
  await expect(center(page)).toBeVisible();
  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await expect(mention.getByText('Не прочитано')).toHaveCount(0);
  await expect(mention.getByRole('button', { name: 'Отметить прочитанным' })).toHaveCount(0);
  await expectUnreadCount(page, 1);
  await expect(assignment.getByText('Не прочитано')).toHaveCount(1);
  // The visible mark is the dot next to the hidden text.
  await expect(
    assignment.getByText('Не прочитано').locator('xpath=preceding-sibling::*[1]'),
  ).toBeVisible();

  const allRead = page.waitForResponse((response) => response.url().endsWith('/read-all'));
  await center(page).getByRole('button', { name: 'Прочитать все' }).click();
  expect((await allRead).status()).toBe(204);
  await expect(center(page).getByText('Не прочитано')).toHaveCount(0);
  await expect(center(page).getByRole('button', { name: 'Прочитать все' })).toHaveCount(0);
  await expect(rows).toHaveCount(2);
  await expectUnreadCount(page, 0);

  // Without the loaded list an empty bell would prove nothing.
  const loaded = page.waitForResponse((response) => response.url().endsWith('/notifications'));
  await page.reload();
  expect((await loaded).status()).toBe(200);
  await bell(page).click();
  await expect(rows).toHaveCount(2);
  await expect(center(page).getByText('Не прочитано')).toHaveCount(0);
  await expectUnreadCount(page, 0);
});

test('Vera sees an invitation of Gleb in the center and declines it', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  const beta = await createOrganization(gleb, 'Beta');
  await inviteMembers(gleb, beta, [vera.user.email]);

  const page = await vera.openPage();
  await page.goto(`/o/${acme.slug}`);
  await expectUnreadCount(page, 1);
  await expect(page.getByRole('button', { name: /^Acme/ })).toContainText('1');

  await bell(page).click();
  const invitations = center(page).getByRole('region', { name: 'Приглашения' });
  await invitations.getByRole('link', { name: 'Глеб приглашает вас в Beta' }).click();

  await expect(page).toHaveURL('/onboarding');
  await expect(center(page)).toBeHidden();
  const declined = page.waitForResponse((response) => response.url().endsWith('/decline'));
  await page.getByRole('button', { name: 'Отклонить' }).click();
  expect((await declined).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Отклонить' })).toHaveCount(0);

  const loaded = page.waitForResponse((response) => response.url().endsWith('/me/invitations'));
  await page.getByRole('link', { name: 'Acme' }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}`);
  await bell(page).click();
  expect((await loaded).status()).toBe(200);
  await expect(center(page).getByText('Уведомлений пока нет')).toBeVisible();
  await expect(invitations).toHaveCount(0);
  await expectUnreadCount(page, 0);
});

test('Vera keeps the notifications of two organizations apart and loses the ones of deleted content and of a left organization', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  updateIssue,
  addProjectMember,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const bet = await createProject(anna, beta, { name: 'Bet', key: 'BET' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  for (const [organization, project] of [
    [acme, takt],
    [beta, bet],
  ] as const) {
    await joinOrganization(vera, organization, (emails) =>
      inviteMembers(anna, organization, emails),
    );
    await addProjectMember(anna, organization, project, {
      membershipId: await membershipIdOf(anna, organization, vera),
      role: 'member',
    });
  }
  const veraId = await userIdOf(anna, acme, takt, 'Вера');
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));

  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Описать релиз' });
  await createIssue(anna, beta, bet, { type: 'task', title: 'Проверить стенд' });
  await updateIssue(anna, acme, takt, 'TKT-1', { assigneeId: veraId });
  await addComment(anna, acme, takt, 'TKT-1', commentBody('Начни с линтера'));
  await updateIssue(anna, acme, takt, 'TKT-2', { assigneeId: veraId });
  const mentionCommentId = await addComment(
    anna,
    acme,
    takt,
    'TKT-2',
    commentBody('посмотри', { id: veraId, label: 'Вера' }),
  );
  await updateIssue(anna, beta, bet, 'BET-1', { assigneeId: veraId });

  const page = await vera.openPage();
  const rows = rowsOf(center(page));
  const openCenterOf = async (organization: OrganizationSummary, unread: number) => {
    await page.goto(`/o/${organization.slug}`);
    await expectUnreadCount(page, unread);
    await bell(page).click();
  };

  await openCenterOf(acme, 4);
  await expect(rows).toHaveCount(4);
  await expect(rows.filter({ hasText: 'TKT-' })).toHaveCount(4);
  await openCenterOf(beta, 1);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('BET-1');

  const comment = await anna.api.delete(
    `${projectUrl(acme, takt)}/issues/TKT-2/comments/${mentionCommentId}`,
    { headers: HEADERS },
  );
  expect(comment.status(), 'comment was not deleted').toBe(204);
  await openCenterOf(acme, 3);
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: 'Анна упоминает вас в комментарии' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'TKT-2' })).toContainText('Анна назначает вам задачу');

  const issue = await anna.api.delete(`${projectUrl(acme, takt)}/issues/TKT-1`, {
    headers: HEADERS,
  });
  expect(issue.status(), 'issue was not deleted').toBe(204);
  await openCenterOf(acme, 1);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('TKT-2');

  const removed = await anna.api.delete(
    `${BACKEND_URL}/api/organizations/${acme.id}/members/${await membershipIdOf(anna, acme, vera)}`,
    { headers: HEADERS },
  );
  expect(removed.status(), 'member was not removed').toBe(204);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));

  await openCenterOf(acme, 0);
  await expect(center(page).getByText('Уведомлений пока нет')).toBeVisible();
  await openCenterOf(beta, 1);
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('BET-1');

  const betaUrl = `${BACKEND_URL}/api/organizations/${beta.id}/notifications`;
  const own = await vera.api.get(betaUrl);
  const [veraNotification] = ((await own.json()) as { notifications: Array<{ id: string }> })
    .notifications;
  expect(veraNotification, 'Vera has no notification in Beta').toBeDefined();
  const foreign = [
    await gleb.api.get(betaUrl),
    await gleb.api.put(`${betaUrl}/${veraNotification!.id}/read`, { headers: HEADERS }),
    await gleb.api.post(`${betaUrl}/read-all`, {
      headers: HEADERS,
      data: { through: veraNotification!.id },
    }),
  ];
  for (const response of foreign) {
    expect(response.status()).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  }
  await page.reload();
  await expectUnreadCount(page, 1);
});
