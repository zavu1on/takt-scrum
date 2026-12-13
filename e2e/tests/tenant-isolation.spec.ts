import { expect, test } from '../fixtures';

const BACKEND_URL = 'http://localhost:5000';

test('a user of two organizations does not see a third one and gets 404 for it', async ({
  createAccount,
  verifyEmail,
  createOrganization,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const gamma = await createOrganization(anna, 'Gamma');

  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}`);
  await page.getByRole('button', { name: /^Acme/ }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByText('Gamma', { exact: true })).toBeVisible();
  await expect(menu.getByText('Beta', { exact: true })).toBeHidden();
  await page.keyboard.press('Escape');

  await page.goto(`/o/${beta.slug}`);
  await expect(page.getByRole('heading', { name: 'Организация не найдена' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');

  for (const path of ['', '/members', '/invitations']) {
    const response = await anna.api.get(`${BACKEND_URL}/api/organizations/${beta.id}${path}`);
    expect(response.status(), `GET ${path || 'settings'}`).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  }

  // Control: the same requests for her own organization are allowed.
  const own = await anna.api.get(`${BACKEND_URL}/api/organizations/${gamma.id}/members`);
  expect(own.status()).toBe(200);
});

test('a project of another organization is not found by the address of the own one, and its list is 404', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const anna = await createAccount('Анна');
  await verifyEmail(anna);
  const acme = await createOrganization(anna, 'Acme');
  const beta = await createOrganization(anna, 'Beta');
  await createProject(anna, beta, { name: 'Bet', key: 'BET' });

  const page = await anna.openPage();
  await page.goto(`/o/${acme.slug}/p/BET/backlog`);
  await expect(page.getByRole('heading', { name: 'Проект не найден' })).toBeVisible();

  const gleb = await createAccount('Глеб');
  const response = await gleb.api.get(`${BACKEND_URL}/api/organizations/${beta.id}/projects`);
  expect(response.status()).toBe(404);
  expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
});
