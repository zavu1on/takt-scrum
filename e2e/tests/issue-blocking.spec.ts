import { expect, test } from '../fixtures';
import { joinOrganization, membershipIdOf } from '../support/organization-members';

test('lead blocks an issue from the card, a viewer sees the banner, a member unblocks it', async ({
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
  for (let index = 2; index <= 4; index++) {
    await createIssue(anna, acme, takt, { type: 'task', title: `Задача ${index}` });
  }
  await createIssue(anna, acme, takt, { type: 'task', title: 'Получить ключи' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const card = page.getByRole('dialog');

  await card.getByRole('button', { name: 'Заблокировать' }).click();
  await page.getByRole('textbox', { name: 'Причина' }).fill('Нужны ключи');
  await page.getByRole('combobox', { name: /^Блокирующая задача/ }).click();
  await page.getByRole('option', { name: 'TKT-5 Получить ключи' }).click();
  await page.getByRole('button', { name: 'Сохранить' }).click();

  const banner = card.getByRole('region', { name: 'Заблокировано' });
  await expect(banner).toContainText('Нужны ключи');
  await expect(
    banner.getByRole('link', { name: 'Блокирующая задача: TKT-5 Получить ключи' }),
  ).toBeVisible();

  await page.reload();
  await expect(banner).toContainText('Нужны ключи');
  await card.getByRole('tab', { name: 'История' }).click();
  await expect(card.getByText('Заблокировано: Нужны ключи')).toBeVisible();
  await expect(card.getByText('Блокирующая задача: TKT-5 Получить ключи').last()).toBeVisible();

  await page.keyboard.press('Escape');
  const backlog = page.getByRole('region', { name: 'Бэклог' });
  await expect(backlog.getByLabel('Заблокировано: Нужны ключи')).toBeVisible();

  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  await joinOrganization(gleb, acme, (emails) => inviteMembers(anna, acme, emails));
  const glebPage = await gleb.openPage();
  await glebPage.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const glebBanner = glebPage.getByRole('dialog').getByRole('region', { name: 'Заблокировано' });
  await expect(glebBanner).toContainText('Нужны ключи');
  await expect(glebBanner.getByRole('button')).toHaveCount(0);

  const vera = await createAccount('Вера');
  await verifyEmail(vera);
  await joinOrganization(vera, acme, (emails) => inviteMembers(anna, acme, emails));
  await addProjectMember(anna, acme, takt, {
    membershipId: await membershipIdOf(anna, acme, vera),
    role: 'member',
  });
  const veraPage = await vera.openPage();
  await veraPage.goto(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  const veraCard = veraPage.getByRole('dialog');
  await veraCard.getByRole('button', { name: 'Снять блокировку' }).click();
  await expect(veraCard.getByRole('region', { name: 'Заблокировано' })).toBeHidden();
  await veraPage.keyboard.press('Escape');
  await expect(
    veraPage.getByRole('region', { name: 'Бэклог' }).getByLabel(/^Заблокировано/),
  ).toHaveCount(0);
});
