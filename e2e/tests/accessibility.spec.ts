import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import { checkScreen, expectAccessible, useVariant, VARIANTS } from '../support/accessibility';
import { waitForInvitation } from '../support/mailpit';
import { joinOrganization, membershipIdOf } from '../support/organization-members';
import { createSprint, moveIssue, startSprint } from '../support/sprint-board';

test.describe.configure({ mode: 'parallel' });

/** A page with a button that has only an icon, so it has no accessible name. */
const UNNAMED_BUTTON = `<!doctype html><html lang="ru"><head><title>Takt</title></head><body>
<main><button id="icon"><svg width="16" height="16" aria-hidden="true"></svg></button></main>
</body></html>`;

test.describe('the check itself', () => {
  test('a violation fails the check, which names the screen, theme, rule and element', async ({
    page,
  }) => {
    await page.setContent(UNNAMED_BUTTON);

    await expect(expectAccessible(page, { screen: 'sample', exceptions: [] })).rejects.toThrow(
      /screen "sample", light theme, \d+ px: rule button-name .*element #icon/,
    );
  });

  test('an exception covers its rule on its screen only', async ({ page }) => {
    await page.setContent(UNNAMED_BUTTON);
    const exceptions = [{ rule: 'button-name', screen: 'sample', reason: 'test' }];

    await expectAccessible(page, { screen: 'sample', exceptions });
    await expect(expectAccessible(page, { screen: 'other', exceptions })).rejects.toThrow(
      /screen "other".*rule button-name/,
    );
  });

  test('an exception without a violation fails the check and is named', async ({ page }) => {
    await page.setContent(UNNAMED_BUTTON);
    await page.locator('#icon').evaluate((button) => button.setAttribute('aria-label', 'Меню'));
    const exceptions = [{ rule: 'button-name', screen: 'sample', reason: 'fixed long ago' }];

    await expect(expectAccessible(page, { screen: 'sample', exceptions })).rejects.toThrow(
      /stale exception for rule button-name \("fixed long ago"\)/,
    );
  });
});

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole('heading', { name, exact: true });

for (const variant of VARIANTS) {
  test(`the guest pages have no violations: ${variant.name}`, async ({
    page,
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const email = `vera-${randomUUID()}@example.com`;
    await inviteMembers(anna, acme, [email]);
    const { link } = await waitForInvitation(email, 'Анна', 'Acme');
    await useVariant(page, variant);
    const check = (screen: string, path: string, name: string) =>
      checkScreen(page, variant, screen, path, heading(page, name));

    await check('login', '/login', 'Вход');
    await check('signup', '/signup', 'Регистрация');
    await check('forgot password', '/forgot', 'Восстановление пароля');
    await check('new password', '/reset/any-token', 'Новый пароль');
    await check('invitation', link, 'Анна приглашает вас в Acme');
    await check('not found', '/no-such-page', 'Страница не найдена');
  });

  test(`a planned sprint, invitations and the wizard have no violations: ${variant.name}`, async ({
    createAccount,
    verifyEmail,
    createOrganization,
    inviteMembers,
    createProject,
    createIssue,
  }) => {
    const anna = await createAccount('Анна');
    await verifyEmail(anna);
    const acme = await createOrganization(anna, 'Acme');
    const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
    const issue = await createIssue(anna, acme, takt, {
      type: 'story',
      title: 'Оплата заказа',
      storyPoints: 5,
    });
    const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', {
      startDate: '2027-02-01',
      endDate: '2027-02-14',
    });
    await moveIssue(anna, acme, takt, issue.id, sprintId);
    const invited = `vera-${randomUUID()}@example.com`;
    await inviteMembers(anna, acme, [invited]);
    const newcomer = await createAccount('Борис');

    const page = await anna.openPage();
    await useVariant(page, variant);
    const check = (screen: string, path: string, ready: Locator) =>
      checkScreen(page, variant, screen, path, ready);
    const project = `/o/${acme.slug}/p/TKT`;

    await check('planned sprint', `${project}/sprints/1`, heading(page, 'Спринт 1'));
    await check(
      'backlog with a planned sprint',
      `${project}/backlog`,
      page.getByRole('button', { name: 'Начать спринт' }),
    );
    await check(
      'pending invitations',
      `/o/${acme.slug}/settings/invitations`,
      page.getByText(invited),
    );
    await check('organization list', '/onboarding', heading(page, 'Ваши организации'));
    await check(
      'wizard: colleagues',
      `/onboarding/new/${acme.slug}/colleagues`,
      page.getByRole('heading', { level: 1 }),
    );
    await check(
      'wizard: first project',
      `/onboarding/new/${acme.slug}/project`,
      page.getByRole('heading', { level: 1 }),
    );

    const newPage = await newcomer.openPage();
    await useVariant(newPage, variant);
    await checkScreen(
      newPage,
      variant,
      'welcome',
      '/onboarding',
      heading(newPage, 'Добро пожаловать, Борис!'),
    );
    await checkScreen(
      newPage,
      variant,
      'wizard: new organization',
      '/onboarding/new',
      heading(newPage, 'Новая организация'),
    );
  });
}

// Monday, 10:00 in Moscow: the check-in form opens only on a working day of a running sprint.
test.describe('layers', () => {
  test.use({ now: '2027-01-11T07:00:00Z' });

  for (const theme of ['light', 'dark'] as const) {
    test(`the layers over a page have no violations: ${theme} theme`, async ({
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
      const dates = { startDate: '2027-01-11', endDate: '2027-01-24' };
      const issue = await createIssue(anna, acme, takt, {
        type: 'story',
        title: 'Оплата заказа',
        storyPoints: 5,
      });
      const sprintId = await createSprint(anna, acme, takt, 'Спринт 1', dates);
      await moveIssue(anna, acme, takt, issue.id, sprintId);
      await startSprint(anna, acme, takt, sprintId, { goal: 'Запустить', ...dates });
      // Another project without a running sprint, so «Начать спринт» is available.
      const web = await createProject(anna, acme, { name: 'Web', key: 'WEB' });
      const planned = await createIssue(anna, acme, web, { type: 'task', title: 'Лендинг' });
      const plannedId = await createSprint(anna, acme, web, 'Спринт 1', dates);
      await moveIssue(anna, acme, web, planned.id, plannedId);
      // Another member assigns the issue, so the notification center has a row.
      const boris = await createAccount('Борис');
      await verifyEmail(boris);
      await joinOrganization(boris, acme, (emails) => inviteMembers(anna, acme, emails));
      await addProjectMember(anna, acme, takt, {
        membershipId: await membershipIdOf(anna, acme, boris),
        role: 'member',
      });
      const me = (await (await anna.api.get('http://localhost:5000/api/me')).json()) as {
        id: string;
      };
      await updateIssue(boris, acme, takt, issue.key, {
        assigneeId: me.id,
        acceptanceCriteria: [{ text: 'Чек приходит на email', done: false }],
      });

      const page = await anna.openPage();
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.emulateMedia({ colorScheme: theme });
      const check = async (screen: string, layer: Locator) => {
        await expect(layer).toBeVisible();
        await expectAccessible(page, { screen, layer });
      };
      const dialog = (name: string | RegExp) => page.getByRole('dialog', { name });
      const close = async (layer: Locator) => {
        await page.keyboard.press('Escape');
        await expect(layer).toBeHidden();
      };
      const project = `/o/${acme.slug}/p/TKT`;

      await page.goto(`${project}/board/issues/${issue.key}`);
      const html = page.locator('html');
      if (theme === 'dark') await expect(html).toHaveClass(/\bdark\b/);
      else await expect(html).not.toHaveClass(/\bdark\b/);
      const card = dialog(/Оплата заказа/);
      await expect(card.getByText('Чек приходит на email')).toBeVisible();
      await check('issue card', card);
      await close(card);

      await page.keyboard.press('Control+k');
      const palette = dialog('Командная палитра');
      await expect(palette.getByRole('option').first()).toBeVisible();
      await check('command palette', palette);
      await close(palette);

      await page.keyboard.press('?');
      const sheet = dialog('Горячие клавиши');
      await check('hotkey cheat sheet', sheet);
      await close(sheet);

      await page.getByRole('banner').getByRole('button', { name: 'Уведомления: 1' }).click();
      const center = dialog('Уведомления');
      await expect(center.getByText('TKT-1').first()).toBeVisible();
      await check('notification center', center);
      await close(center);

      await page.getByRole('banner').getByRole('button', { name: 'Анна' }).click();
      const menu = page.getByRole('menu');
      await check('user menu', menu);
      await close(menu);

      await page.goto(`/o/${acme.slug}`);
      await page.getByRole('button', { name: '+ Проект' }).click();
      const newProject = dialog('Новый проект');
      await check('new project dialog', newProject);
      await close(newProject);

      await page.goto(`/o/${acme.slug}/p/WEB/backlog`);
      await page.getByRole('button', { name: 'Начать спринт' }).click();
      const start = dialog('Начать «Спринт 1»');
      await check('start sprint dialog', start);
      await close(start);

      await page.goto(`${project}/sprints/1`);
      await page.getByRole('button', { name: 'Чек-ин', exact: true }).click();
      const checkIn = dialog('Чек-ин');
      await expect(checkIn.getByRole('textbox', { name: 'Что сделал' })).toBeVisible();
      await check('check-in form', checkIn);
    });
  }
});
