import { randomUUID } from 'node:crypto';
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

test('the project members of another organization are 404 for read and add', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  await createProject(boris, beta, { name: 'Bet', key: 'BET' });

  const gleb = await createAccount('Глеб');
  const url = `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET/members`;

  const read = await gleb.api.get(url);
  expect(read.status()).toBe(404);
  expect(await read.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

  const add = await gleb.api.post(url, {
    headers: { Origin: 'http://localhost:3000' },
    data: { membershipId: randomUUID(), role: 'member' },
  });
  expect(add.status()).toBe(404);
  expect(await add.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
});

test('the backlog and issue creation of another organization are 404', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  await createProject(boris, beta, { name: 'Bet', key: 'BET' });

  const gleb = await createAccount('Глеб');
  const url = `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET`;

  const backlog = await gleb.api.get(`${url}/backlog`);
  expect(backlog.status()).toBe(404);
  expect(await backlog.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

  const create = await gleb.api.post(`${url}/issues`, {
    headers: { Origin: 'http://localhost:3000' },
    data: { type: 'task', title: 'Чужая задача' },
  });
  expect(create.status()).toBe(404);
  expect(await create.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
});

test('the backlog position of an issue in another organization is 404 and the order stays', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  const project = await createProject(boris, beta, { name: 'Bet', key: 'BET' });
  const first = await createIssue(boris, beta, project, { type: 'task', title: 'Первая' });
  await createIssue(boris, beta, project, { type: 'task', title: 'Вторая' });
  const third = await createIssue(boris, beta, project, { type: 'task', title: 'Третья' });

  const gleb = await createAccount('Глеб');
  const url = `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET`;

  const move = await gleb.api.put(`${url}/issues/${third.id}/backlog-position`, {
    headers: { Origin: 'http://localhost:3000' },
    data: { afterIssueId: null },
  });
  expect(move.status()).toBe(404);
  expect(await move.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

  const backlog = await boris.api.get(`${url}/backlog`);
  expect(backlog.status()).toBe(200);
  const body = (await backlog.json()) as {
    sections: Array<{ issues: Array<{ id: string; key: string }> }>;
  };
  expect(body.sections[0]!.issues.map((issue) => issue.key)).toEqual(['BET-1', 'BET-2', 'BET-3']);
  expect(body.sections[0]!.issues[0]!.id).toBe(first.id);
});

test('an issue and the labels of another organization are 404 by UUID and by key, and the issue stays', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  const bet = await createProject(boris, beta, { name: 'Bet', key: 'BET' });
  const issue = await createIssue(boris, beta, bet, { type: 'task', title: 'Задача Beta' });

  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  const acme = await createOrganization(gleb, 'Acme');
  const takt = await createProject(gleb, acme, { name: 'Takt', key: 'TKT' });
  const headers = { Origin: 'http://localhost:3000' };
  const betaProject = `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET`;

  for (const ref of [issue.id, issue.key]) {
    const read = await gleb.api.get(`${betaProject}/issues/${ref}`);
    expect(read.status(), `GET ${ref}`).toBe(404);
    expect(await read.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

    const change = await gleb.api.patch(`${betaProject}/issues/${ref}`, {
      headers,
      data: { title: 'Взломано' },
    });
    expect(change.status(), `PATCH ${ref}`).toBe(404);
    expect(await change.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  }

  const labels = await gleb.api.get(`${betaProject}/labels`);
  expect(labels.status()).toBe(404);
  expect(await labels.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  const createLabel = await gleb.api.post(`${betaProject}/labels`, {
    headers,
    data: { name: 'чужая' },
  });
  expect(createLabel.status()).toBe(404);
  expect(await createLabel.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

  const foreign = await gleb.api.get(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/${issue.id}`,
  );
  expect(foreign.status()).toBe(404);
  expect(await foreign.json()).toMatchObject({ code: 'ISSUE_NOT_FOUND' });

  const unchanged = await boris.api.get(`${betaProject}/issues/${issue.id}`);
  expect(unchanged.status()).toBe(200);
  expect(await unchanged.json()).toMatchObject({ key: 'BET-1', title: 'Задача Beta' });
  const betaLabels = await boris.api.get(`${betaProject}/labels`);
  expect(await betaLabels.json()).not.toContain('чужая');
  expect(await betaLabels.text()).not.toContain('чужая');
});

test('the comments of an issue of another organization are 404, and a foreign comment is not changed by the address of the own issue', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  const bet = await createProject(boris, beta, { name: 'Bet', key: 'BET' });
  const issue = await createIssue(boris, beta, bet, { type: 'task', title: 'Задача Beta' });
  const headers = { Origin: 'http://localhost:3000' };
  const betaComments = `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET/issues/${issue.id}/comments`;
  const body = (text: string) => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  const created = await boris.api.post(betaComments, {
    headers,
    data: { body: body('Комментарий Beta') },
  });
  expect(created.status()).toBe(201);
  const commentId = ((await created.json()) as { id: string }).id;

  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  const acme = await createOrganization(gleb, 'Acme');
  const takt = await createProject(gleb, acme, { name: 'Takt', key: 'TKT' });
  await createIssue(gleb, acme, takt, { type: 'task', title: 'Своя задача' });

  const read = await gleb.api.get(betaComments);
  expect(read.status()).toBe(404);
  expect(await read.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
  const add = await gleb.api.post(betaComments, { headers, data: { body: body('Чужой') } });
  expect(add.status()).toBe(404);
  expect(await add.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

  const ownUrl = `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/TKT-1/comments/${commentId}`;
  const change = await gleb.api.patch(ownUrl, { headers, data: { body: body('Взломано') } });
  expect(change.status()).toBe(404);
  expect(await change.json()).toMatchObject({ code: 'COMMENT_NOT_FOUND' });
  const remove = await gleb.api.delete(ownUrl, { headers });
  expect(remove.status()).toBe(404);
  expect(await remove.json()).toMatchObject({ code: 'COMMENT_NOT_FOUND' });

  const unchanged = await boris.api.get(betaComments);
  expect(unchanged.status()).toBe(200);
  const text = await unchanged.text();
  expect(text).toContain('Комментарий Beta');
  expect(text).not.toContain('Взломано');
});

test('the history of an issue of another organization is 404, and a foreign issue UUID in the own project is ISSUE_NOT_FOUND', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  const bet = await createProject(boris, beta, { name: 'Bet', key: 'BET' });
  const issue = await createIssue(boris, beta, bet, { type: 'task', title: 'Задача Beta' });

  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  const acme = await createOrganization(gleb, 'Acme');
  const takt = await createProject(gleb, acme, { name: 'Takt', key: 'TKT' });
  await createIssue(gleb, acme, takt, { type: 'task', title: 'Своя задача' });

  const foreignOrg = await gleb.api.get(
    `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET/issues/${issue.id}/history`,
  );
  expect(foreignOrg.status()).toBe(404);
  expect(await foreignOrg.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

  const foreignUuid = await gleb.api.get(
    `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/${issue.id}/history`,
  );
  expect(foreignUuid.status()).toBe(404);
  expect(await foreignUuid.json()).toMatchObject({ code: 'ISSUE_NOT_FOUND' });
});

test('blocking and deleting an issue of another organization is 404, and a foreign issue UUID in the own project is ISSUE_NOT_FOUND', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const headers = { Origin: 'http://localhost:3000' };
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  const bet = await createProject(boris, beta, { name: 'Bet', key: 'BET' });
  const issue = await createIssue(boris, beta, bet, { type: 'task', title: 'Задача Beta' });

  const gleb = await createAccount('Глеб');
  await verifyEmail(gleb);
  const acme = await createOrganization(gleb, 'Acme');
  const takt = await createProject(gleb, acme, { name: 'Takt', key: 'TKT' });
  await createIssue(gleb, acme, takt, { type: 'task', title: 'Своя задача' });

  const data = { reason: 'Взлом', blockingIssueId: null };
  const betaUrl = `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET/issues/${issue.id}`;
  const acmeUrl = `${BACKEND_URL}/api/organizations/${acme.id}/projects/${takt.key}/issues/${issue.id}`;
  const attempts = [
    { name: 'block', send: (url: string) => gleb.api.put(`${url}/blocker`, { headers, data }) },
    { name: 'unblock', send: (url: string) => gleb.api.delete(`${url}/blocker`, { headers }) },
    { name: 'delete', send: (url: string) => gleb.api.delete(url, { headers }) },
  ];
  for (const { name, send } of attempts) {
    const foreignOrg = await send(betaUrl);
    expect(foreignOrg.status(), `${name} by the address of Beta`).toBe(404);
    expect(await foreignOrg.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });

    const foreignUuid = await send(acmeUrl);
    expect(foreignUuid.status(), `${name} by the UUID in Acme`).toBe(404);
    expect(await foreignUuid.json()).toMatchObject({ code: 'ISSUE_NOT_FOUND' });
  }

  const backlog = await boris.api.get(
    `${BACKEND_URL}/api/organizations/${beta.id}/projects/BET/issues/${issue.id}`,
  );
  expect(backlog.status()).toBe(200);
  expect(await backlog.json()).toMatchObject({ key: 'BET-1', blocker: null });
});

test('the issue search of another organization is 404', async ({
  createAccount,
  verifyEmail,
  createOrganization,
  createProject,
  createIssue,
}) => {
  const boris = await createAccount('Борис');
  await verifyEmail(boris);
  const beta = await createOrganization(boris, 'Beta');
  const bet = await createProject(boris, beta, { name: 'Bet', key: 'BET' });
  await createIssue(boris, beta, bet, { type: 'task', title: 'Вход через SSO' });

  const gleb = await createAccount('Глеб');
  const response = await gleb.api.get(
    `${BACKEND_URL}/api/organizations/${beta.id}/issues/search?q=${encodeURIComponent('вход')}`,
  );
  expect(response.status()).toBe(404);
  expect(await response.json()).toMatchObject({ code: 'ORGANIZATION_NOT_FOUND' });
});
