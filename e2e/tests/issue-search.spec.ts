import { expect, test } from '../fixtures';

test('the header search finds issues of the current organization and opens them', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');
  const takt = await createProject(anna, acme, { name: 'Takt', key: 'TKT' });
  const web = await createProject(anna, acme, { name: 'Web', key: 'WEB' });
  const bet = await createProject(anna, beta, { name: 'Bet', key: 'BET' });
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });
  await createIssue(anna, acme, web, { type: 'task', title: 'Страница входа' });
  await createIssue(anna, beta, bet, { type: 'task', title: 'Вход через SSO' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/projects`);
  const search = page.getByRole('combobox', { name: 'Поиск задач' });
  await search.fill('вход');

  const tkt = page.getByRole('option', { name: /TKT-1 Падает вход/ });
  const wb = page.getByRole('option', { name: /WEB-1 Страница входа/ });
  await expect(tkt).toBeVisible();
  await expect(wb).toBeVisible();
  await expect(page.getByRole('option', { name: /BET-1/ })).toBeHidden();

  await wb.click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/WEB/issues/WEB-1`);
  await expect(page.getByRole('dialog', { name: /WEB-1/ })).toBeVisible();
  await expect(search).toHaveValue('');
  await expect(wb).toBeHidden();

  await search.fill('TKT-1');
  await expect(page.getByRole('option', { name: /^TKT-1 / })).toBeVisible();
  await expect(page.getByRole('option', { name: /^WEB-1 / })).toBeHidden();
  await search.press('Enter');
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  await expect(page.getByRole('dialog', { name: /TKT-1/ })).toBeVisible();

  await page.goto('/me/profile');
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Поиск задач' })).toBeHidden();
});

test('the header search opens from a button on a phone', async ({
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
  await createIssue(anna, acme, takt, { type: 'bug', title: 'Падает вход' });

  const page = await anna.openPage();
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`/o/${acme.slug}/projects`);
  await page.getByRole('button', { name: 'Поиск задач' }).click();
  const search = page.getByRole('combobox', { name: 'Поиск задач' });
  await expect(search).toBeFocused();
  await search.fill('вход');
  await page.getByRole('option', { name: /TKT-1 Падает вход/ }).click();
  await expect(page).toHaveURL(`/o/${acme.slug}/p/TKT/issues/TKT-1`);
  await expect(page.getByRole('dialog')).toBeVisible();
});
