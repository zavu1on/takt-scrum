import { expect, test, type Account, type OrganizationSummary } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';
const HEADERS = { Origin: APP_ORIGIN };

function commentsUrl(organization: OrganizationSummary) {
  return `${BACKEND_URL}/api/organizations/${organization.id}/projects/TKT/issues/TKT-1/comments`;
}

function textDocument(text: string) {
  return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] };
}

/** Adds a plain-text comment through the API and returns its id. */
async function addComment(author: Account, organization: OrganizationSummary, text: string) {
  const response = await author.api.post(commentsUrl(organization), {
    headers: HEADERS,
    data: { body: textDocument(text) },
  });
  expect(response.status(), 'comment was not created').toBe(201);
  return ((await response.json()) as { id: string }).id;
}

test('lead sends a comment with bold text and a mention, sees it after a reload, then edits and deletes it', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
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
  const members = await anna.api.get(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/TKT/members`,
  );
  const veraUserId = ((await members.json()) as Array<{ userId: string; name: string }>).find(
    (member) => member.name === 'Вера',
  )?.userId;
  expect(veraUserId, 'Vera is not a project member').toBeDefined();
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);

  const card = page.getByRole('dialog');
  await expect(card.getByText('Комментариев пока нет')).toBeVisible();
  const editor = card.getByRole('textbox', { name: 'Комментарий' });
  await editor.click();
  await editor.pressSequentially('Готово к ревью');
  for (let i = 0; i < 5; i++) await editor.press('Shift+ArrowLeft');
  await card.getByRole('button', { name: 'Жирный' }).click();
  await editor.press('End');
  await editor.pressSequentially(' @Ве');
  await expect(page.getByRole('option', { name: 'Вера' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(editor.getByText('@Вера')).toBeVisible();

  const created = page.waitForResponse(
    (response) => response.request().method() === 'POST' && response.url().endsWith('/comments'),
  );
  await card.getByRole('button', { name: 'Отправить' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ mentionedUserIds: [veraUserId] });

  const list = card.getByRole('list', { name: /Комментарии/ });
  const verifyComment = async () => {
    const comment = card.getByRole('article');
    await expect(card.getByRole('tab', { name: 'Комментарии 1' })).toBeVisible();
    await expect(comment).toContainText('Готово к ревью');
    await expect(comment.locator('strong', { hasText: 'ревью' })).toBeVisible();
    await expect(comment.getByText('@Вера')).toBeVisible();
  };
  await expect(list).toBeVisible();
  await verifyComment();
  await expect(editor).not.toContainText('Готово');

  await page.reload();
  await verifyComment();

  const comment = card.getByRole('article');
  await comment.getByRole('button', { name: 'Изменить' }).click();
  const edit = card.getByRole('textbox', { name: 'Изменить комментарий' });
  await edit.click();
  await edit.press('ControlOrMeta+a');
  await edit.pressSequentially('Проверила логи');
  await card.getByRole('button', { name: 'Сохранить' }).click();
  await expect(comment).toContainText('Проверила логи');
  await expect(comment.getByText('изменён')).toBeVisible();

  await comment.getByRole('button', { name: 'Удалить' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Удалить комментарий?' });
  await confirmation.getByRole('button', { name: 'Удалить' }).click();
  await expect(card.getByText('Комментариев пока нет')).toBeVisible();
  await expect(card.getByRole('tab', { name: 'Комментарии 0' })).toBeVisible();

  await page.reload();
  await expect(card.getByText('Комментариев пока нет')).toBeVisible();
  await expect(card.getByRole('article')).toHaveCount(0);
});

test('implicit viewer sends a comment with Ctrl+Enter, cannot touch the comment of the lead and the server refuses', async ({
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
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const annaCommentId = await addComment(anna, acme, 'Комментарий Анны');
  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
  const page = await gleb.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);

  const card = page.getByRole('dialog');
  const annaComment = card.getByRole('article').filter({ hasText: 'Комментарий Анны' });
  await expect(annaComment).toBeVisible();
  await expect(annaComment.getByRole('button', { name: 'Изменить' })).toHaveCount(0);
  await expect(annaComment.getByRole('button', { name: 'Удалить' })).toHaveCount(0);

  const editor = card.getByRole('textbox', { name: 'Комментарий' });
  await editor.click();
  await editor.pressSequentially('Комментарий Глеба');
  await editor.press('Control+Enter');
  await expect(card.getByRole('article').filter({ hasText: 'Комментарий Глеба' })).toBeVisible();
  await expect(card.getByRole('tab', { name: 'Комментарии 2' })).toBeVisible();

  const url = `${commentsUrl(acme)}/${annaCommentId}`;
  const patch = await gleb.api.patch(url, {
    headers: HEADERS,
    data: { body: textDocument('Взлом') },
  });
  expect(patch.status()).toBe(403);
  expect(await patch.json()).toMatchObject({ code: 'COMMENT_NOT_AUTHOR' });
  const remove = await gleb.api.delete(url, { headers: HEADERS });
  expect(remove.status()).toBe(403);
  expect(await remove.json()).toMatchObject({ code: 'COMMENT_NOT_AUTHOR' });
});

test('the comment of a member who left the organization shows the author and the mark «бывший участник»', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
  addProjectMember,
  inviteMembers,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  await createIssue(anna, acme, takt, { type: 'task', title: 'Настроить CI' });
  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  const veraMembershipId = await membershipIdOf(anna, acme, vera);
  await addProjectMember(anna, acme, takt, { membershipId: veraMembershipId, role: 'member' });
  await addComment(vera, acme, 'Проверила на стенде');

  const removed = await anna.api.delete(
    `${BACKEND_URL}/api/organizations/${acme.id}/members/${veraMembershipId}`,
    { headers: HEADERS },
  );
  expect(removed.status()).toBe(204);

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const comment = page.getByRole('dialog').getByRole('article');
  await expect(comment).toContainText('Проверила на стенде');
  await expect(comment.getByText('Вера', { exact: true })).toBeVisible();
  await expect(comment.getByText('бывший участник')).toBeVisible();
});
