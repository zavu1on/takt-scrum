import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { OLEG } from '../demo/account';
import { extractLink, waitForInvitation, waitForMail } from '../support/mailpit';
import { insertPulseSnapshots } from '../support/pulse-snapshots';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';
const PASSWORD = 'correct-horse-battery';

/**
 * Prepares the data a page needs before its screenshot and returns the path to open.
 * The page is already signed in for routes with `auth: "user"`.
 *
 * @param page - The page of the screenshot context; `page.request` shares its cookies.
 * @param path - The `path` of the route, which the setup may use as a template.
 * @returns The final path to open, for example with a created project key filled in.
 */
export type ScreenshotSetup = (page: Page, path: string) => Promise<string>;

interface Created {
  id: string;
  name: string;
  slug: string;
}

async function post(api: APIRequestContext, path: string, data?: unknown) {
  return api.post(`${BACKEND_URL}/api${path}`, { headers: { Origin: APP_ORIGIN }, data });
}

/** Confirms the email of the account behind `api` by following the link from the mail. */
async function verify(api: APIRequestContext, email: string) {
  const mail = await waitForMail(email, 'Подтвердите email в Takt');
  const response = await api.get(extractLink(mail));
  expect(response.ok(), 'email verification failed').toBe(true);
}

/** Registers another user in a separate API context. The caller disposes the context. */
async function otherUser(name: string, email = `shots-${randomUUID()}@example.com`) {
  const api = await request.newContext();
  const response = await post(api, '/auth/sign-up/email', {
    name,
    email,
    password: PASSWORD,
    timezone: 'Europe/Moscow',
  });
  expect(response.ok(), `sign-up failed: ${response.status()}`).toBe(true);
  return { api, email };
}

async function createOrg(api: APIRequestContext, name: string): Promise<Created> {
  const response = await post(api, '/organizations', {
    name,
    slug: `org-${randomUUID().slice(0, 8)}`,
  });
  expect(response.status(), 'organization was not created').toBe(201);
  return (await response.json()) as Created;
}

async function currentEmail(page: Page): Promise<string> {
  const response = await page.request.get(`${BACKEND_URL}/api/me`);
  return ((await response.json()) as { email: string }).email;
}

/** Verifies the signed-in user and makes them the Owner of a new organization. */
async function ownOrganization(page: Page): Promise<Created> {
  await verify(page.request, await currentEmail(page));
  return createOrg(page.request, 'Acme');
}

/** Another verified user owns "Acme" and invites `email`; returns the invitation link. */
async function inviteFromAnotherOwner(email: string) {
  const owner = await otherUser('Борис Орлов');
  await verify(owner.api, owner.email);
  const org = await createOrg(owner.api, 'Acme');
  const response = await post(owner.api, `/organizations/${org.id}/invitations`, {
    emails: [email],
    role: 'member',
  });
  expect(response.status()).toBe(201);
  const { link } = await waitForInvitation(email, 'Борис Орлов', 'Acme');
  await owner.api.dispose();
  return link;
}

/** Creates a project in the organization as the signed-in user. */
async function createProject(page: Page, org: Created, name: string, key: string) {
  const response = await post(page.request, `/organizations/${org.id}/projects`, { name, key });
  expect(response.status(), `project ${key} was not created`).toBe(201);
}

/** Adds a verified user to the organization through an invitation; returns the membership id. */
async function addOrgMember(page: Page, org: Created, name: string) {
  const member = await otherUser(name);
  await verify(member.api, member.email);
  await post(page.request, `/organizations/${org.id}/invitations`, {
    emails: [member.email],
    role: 'member',
  });
  const incoming = await member.api.get(`${BACKEND_URL}/api/me/invitations`);
  const [first] = (await incoming.json()) as Array<{ id: string }>;
  const accepted = await post(member.api, `/me/invitations/${first!.id}/accept`);
  expect(accepted.ok(), 'invitation was not accepted').toBe(true);
  await member.api.dispose();
  const list = await page.request.get(`${BACKEND_URL}/api/organizations/${org.id}/members`);
  const members = (await list.json()) as Array<{ membershipId: string; email: string }>;
  return members.find((item) => item.email === member.email)!.membershipId;
}

async function createIssues(
  page: Page,
  org: Created,
  key: string,
  issues: Array<{ type: string; title: string; storyPoints?: number }>,
) {
  for (const issue of issues) {
    const response = await post(
      page.request,
      `/organizations/${org.id}/projects/${key}/issues`,
      issue,
    );
    expect(response.status(), `issue "${issue.title}" was not created`).toBe(201);
  }
}

/**
 * Opens the page and waits for its data, then returns the same path with a hash.
 * The capture spec shoots right after the main landmark appears, which is before the data
 * loads. A hash-only change is a same-document navigation, so the loaded page stays.
 */
async function openLoaded(page: Page, path: string, loaded: Locator) {
  await page.goto(path);
  await expect(loaded.first()).toBeVisible();
  return `${path}#shot`;
}

type Doc = { type: 'doc'; content: unknown[] };

function paragraph(...content: unknown[]) {
  return { type: 'paragraph', content };
}

function text(value: string) {
  return { type: 'text', text: value };
}

function doc(...content: unknown[]): Doc {
  return { type: 'doc', content };
}

async function expectOk(response: { ok(): boolean; status(): number }, what: string) {
  expect(response.ok(), `${what} failed: ${response.status()}`).toBe(true);
}

interface M2Project {
  org: Created;
  /** Issue ids by number, TKT-1 is the epic. */
  ids: string[];
  veraUserId: string;
  veraApi: APIRequestContext;
  labelIds: string[];
}

/**
 * Project TKT for the M2 screenshots: an epic, five issues, two labels and a member Вера
 * who is a Member of the project. The caller disposes `veraApi`.
 */
async function seedM2Project(page: Page): Promise<M2Project> {
  const org = await ownOrganization(page);
  await createProject(page, org, 'Takt', 'TKT');
  const base = `/organizations/${org.id}/projects/TKT`;

  const vera = await otherUser('Вера Крылова');
  await verify(vera.api, vera.email);
  await post(page.request, `/organizations/${org.id}/invitations`, {
    emails: [vera.email],
    role: 'member',
  });
  const incoming = await vera.api.get(`${BACKEND_URL}/api/me/invitations`);
  const [invitation] = (await incoming.json()) as Array<{ id: string }>;
  await expectOk(await post(vera.api, `/me/invitations/${invitation!.id}/accept`), 'accept');
  const members = (await (
    await page.request.get(`${BACKEND_URL}/api/organizations/${org.id}/members`)
  ).json()) as Array<{ membershipId: string; email: string }>;
  const membershipId = members.find((item) => item.email === vera.email)!.membershipId;
  await expectOk(
    await post(page.request, `${base}/members`, {
      membershipId,
      role: 'member',
      scrumRole: 'developer',
    }),
    'add project member',
  );
  const projectMembers = (await (
    await page.request.get(`${BACKEND_URL}/api/organizations/${org.id}/projects/TKT/members`)
  ).json()) as Array<{ userId: string; name: string }>;
  const veraUserId = projectMembers.find((item) => item.name === 'Вера Крылова')!.userId;

  const specs = [
    { type: 'epic', title: 'Управление проектами' },
    { type: 'story', title: 'Создание проекта', storyPoints: 5 },
    { type: 'story', title: 'Участники проекта', storyPoints: 8 },
    { type: 'task', title: 'Настроить CI', storyPoints: 3 },
    { type: 'bug', title: 'Падает вход по ссылке', storyPoints: 2 },
    { type: 'task', title: 'Получить ключи от хостинга', storyPoints: 1 },
  ];
  const ids: string[] = [];
  for (const spec of specs) {
    const response = await post(page.request, `${base}/issues`, spec);
    expect(response.status(), `issue "${spec.title}" was not created`).toBe(201);
    ids.push(((await response.json()) as { id: string }).id);
  }

  const labelIds: string[] = [];
  for (const name of ['backend', 'ux']) {
    const response = await post(page.request, `${base}/labels`, { name });
    await expectOk(response, `label ${name}`);
    labelIds.push(((await response.json()) as { id: string }).id);
  }
  return { org, ids, veraUserId, veraApi: vera.api, labelIds };
}

/** Fills the card of TKT-3 with every field and a few changes for the history. */
async function fillCard(page: Page, project: M2Project) {
  const url = `${BACKEND_URL}/api/organizations/${project.org.id}/projects/TKT/issues/TKT-3`;
  const patch = (data: unknown) =>
    page.request.patch(url, { headers: { Origin: APP_ORIGIN }, data });
  await expectOk(await patch({ priority: 'high' }), 'priority');
  await expectOk(await patch({ status: 'in_progress' }), 'status');
  await expectOk(
    await patch({
      description: doc(
        paragraph(text('Лид или Member добавляет коллегу в проект и выбирает его роль.')),
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [paragraph(text('Роль Lead, Member или Viewer'))] },
            { type: 'listItem', content: [paragraph(text('Скрам-роль необязательна'))] },
          ],
        },
      ),
      acceptanceCriteria: [
        { text: 'Участник появляется в списке проекта', done: true },
        { text: 'Viewer не видит кнопок изменения', done: false },
      ],
      assigneeId: project.veraUserId,
      epicId: project.ids[0],
      labelIds: project.labelIds,
    }),
    'card fields',
  );
}

/** Scrolls the card to its end, so that the tab content is in the screenshot. */
async function scrollCardToEnd(page: Page) {
  await page.getByRole('dialog').evaluate((card) => {
    for (const element of [card, ...card.querySelectorAll<HTMLElement>('*')]) {
      if (element.scrollHeight > element.clientHeight) element.scrollTop = element.scrollHeight;
    }
  });
}

async function openCard(page: Page, project: M2Project, loaded: string) {
  const path = `/o/${project.org.slug}/p/TKT/issues/TKT-3`;
  await page.goto(path);
  await expect(page.getByRole('dialog').getByText(loaded).first()).toBeVisible();
  return `${path}#shot`;
}

interface SprintProject {
  org: Created;
}

/**
 * Project TKT with an active "Спринт 1" (four issues, some already moved across the board)
 * and a planned "Спринт 2" with one issue; two issues stay in the backlog.
 */
async function seedSprints(page: Page): Promise<SprintProject> {
  const org = await ownOrganization(page);
  await createProject(page, org, 'Takt', 'TKT');
  const base = `/organizations/${org.id}/projects/TKT`;
  const headers = { Origin: APP_ORIGIN };
  const specs = [
    { type: 'story', title: 'Форма входа', storyPoints: 5 },
    { type: 'bug', title: 'Падает экспорт', storyPoints: 2 },
    { type: 'task', title: 'Настроить CI', storyPoints: 3 },
    { type: 'story', title: 'Участники проекта', storyPoints: 8 },
    { type: 'task', title: 'Обновить README', storyPoints: 1 },
    { type: 'story', title: 'Уведомления по почте', storyPoints: 5 },
  ];
  const ids: string[] = [];
  for (const spec of specs) {
    const response = await post(page.request, `${base}/issues`, spec);
    expect(response.status(), `issue "${spec.title}" was not created`).toBe(201);
    ids.push(((await response.json()) as { id: string }).id);
  }
  const sprint = async (name: string, startDate: string, endDate: string) => {
    const response = await post(page.request, `${base}/sprints`, { name, startDate, endDate });
    expect(response.status(), `sprint "${name}" was not created`).toBe(201);
    return ((await response.json()) as { id: string }).id;
  };
  const move = async (issueId: string, sprintId: string, afterIssueId: string | null) => {
    const response = await page.request.put(
      `${BACKEND_URL}/api${base}/issues/${issueId}/backlog-position`,
      {
        headers,
        data: { sprintId, afterIssueId },
      },
    );
    expect(response.status(), 'issue was not moved').toBe(204);
  };
  const dates = { startDate: '2027-01-04', endDate: '2027-01-17' };
  const sprint1 = await sprint('Спринт 1', dates.startDate, dates.endDate);
  const sprint2 = await sprint('Спринт 2', '2027-01-18', '2027-01-31');
  await move(ids[0]!, sprint1, null);
  await move(ids[1]!, sprint1, ids[0]!);
  await move(ids[2]!, sprint1, ids[1]!);
  await move(ids[3]!, sprint1, ids[2]!);
  await move(ids[5]!, sprint2, null);
  await expectOk(
    await post(page.request, `${base}/sprints/${sprint1}/start`, {
      goal: 'Запустить онбординг',
      ...dates,
    }),
    'start sprint',
  );
  for (const [number, status] of [
    [2, 'in_progress'],
    [3, 'review'],
    [4, 'done'],
  ] as const) {
    const response = await page.request.patch(`${BACKEND_URL}/api${base}/issues/TKT-${number}`, {
      headers,
      data: { status },
    });
    await expectOk(response, `status of TKT-${number}`);
  }
  return { org };
}

/** The dates of the M3 screens: the browser clock shows the 7th day of "Спринт 1". */
const M3_NOW = '2027-01-10T09:00:00Z';
const M3_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };

interface M3Project {
  org: Created;
  path: (route: string) => string;
}

/**
 * Project TKT with "Спринт 1" (planned or started) and a planned "Спринт 2".
 * A started sprint has cards in every column and three entries in the scope journal.
 * Every request carries the same fixed time, so dates do not depend on the day of the run.
 */
async function seedM3Project(page: Page, state: 'planned' | 'active'): Promise<M3Project> {
  const org = await ownOrganization(page);
  await createProject(page, org, 'Takt', 'TKT');
  const base = `/organizations/${org.id}/projects/TKT`;
  const headers = { Origin: APP_ORIGIN, 'X-Takt-Now': M3_NOW };
  const api = `${BACKEND_URL}/api${base}`;
  const me = (await (await page.request.get(`${BACKEND_URL}/api/me`)).json()) as { id: string };
  const specs = [
    { type: 'story', title: 'Форма входа', storyPoints: 5 },
    { type: 'bug', title: 'Падает экспорт', storyPoints: 2 },
    { type: 'task', title: 'Настроить CI', storyPoints: 3 },
    { type: 'story', title: 'Участники проекта', storyPoints: 8 },
    { type: 'task', title: 'Обновить README', storyPoints: 1 },
    { type: 'story', title: 'Уведомления по почте', storyPoints: 5 },
  ];
  const ids: string[] = [];
  for (const spec of specs) {
    const response = await post(page.request, `${base}/issues`, spec);
    expect(response.status(), `issue "${spec.title}" was not created`).toBe(201);
    ids.push(((await response.json()) as { id: string }).id);
  }
  const sprint = async (name: string, startDate: string, endDate: string) => {
    const response = await post(page.request, `${base}/sprints`, { name, startDate, endDate });
    expect(response.status(), `sprint "${name}" was not created`).toBe(201);
    return ((await response.json()) as { id: string }).id;
  };
  const move = async (issueId: string, sprintId: string | null, afterIssueId: string | null) => {
    const response = await page.request.put(`${api}/issues/${issueId}/backlog-position`, {
      headers,
      data: { sprintId, afterIssueId },
    });
    await expectOk(response, 'move');
  };
  const patch = async (number: number, data: unknown) => {
    const response = await page.request.patch(`${api}/issues/TKT-${number}`, { headers, data });
    await expectOk(response, `change of TKT-${number}`);
  };
  const sprint1 = await sprint('Спринт 1', M3_DATES.startDate, M3_DATES.endDate);
  const sprint2 = await sprint('Спринт 2', '2027-01-18', '2027-01-31');
  await move(ids[0]!, sprint1, null);
  await move(ids[1]!, sprint1, ids[0]!);
  await move(ids[2]!, sprint1, ids[1]!);
  await move(ids[3]!, sprint1, ids[2]!);
  await move(ids[5]!, sprint2, null);
  await patch(1, { assigneeId: me.id });
  await patch(3, { assigneeId: me.id });
  if (state === 'active') {
    const started = await page.request.post(`${api}/sprints/${sprint1}/start`, {
      headers,
      data: { goal: 'Запустить онбординг', ...M3_DATES },
    });
    await expectOk(started, 'start sprint');
    await patch(2, { status: 'in_progress' });
    await patch(3, { status: 'review' });
    await patch(4, { status: 'done' });
    await move(ids[4]!, sprint1, ids[3]!);
    await patch(2, { storyPoints: 3 });
    await move(ids[2]!, null, null);
    await move(ids[2]!, sprint1, ids[1]!);
  }
  await page.clock.setFixedTime(new Date(M3_NOW));
  return { org, path: (route) => route.replace(':orgSlug', org.slug) };
}

/** Completes "Спринт 1" through the API; open issues go to the planned "Спринт 2". */
async function completeFirstSprint(page: Page, org: Created) {
  const base = `/organizations/${org.id}/projects/TKT`;
  const backlog = await page.request.get(`${BACKEND_URL}/api${base}/board`);
  const { sprint } = (await backlog.json()) as { sprint: { id: string } };
  const response = await page.request.post(
    `${BACKEND_URL}/api${base}/sprints/${sprint.id}/complete`,
    {
      headers: { Origin: APP_ORIGIN, 'X-Takt-Now': M3_NOW },
      data: { openIssuesTo: 'next_sprint', newSprintName: 'Спринт 3' },
    },
  );
  await expectOk(response, 'complete sprint');
}

/** Completes the started "Спринт 2" too, so the history has two rows. */
async function completeSecondSprint(page: Page, org: Created) {
  const base = `${BACKEND_URL}/api/organizations/${org.id}/projects/TKT`;
  const headers = { Origin: APP_ORIGIN, 'X-Takt-Now': M3_NOW };
  const backlog = await page.request.get(`${base}/backlog`);
  const { sections } = (await backlog.json()) as {
    sections: Array<{ sprint?: { id: string; name: string } }>;
  };
  const second = sections.find((section) => section.sprint?.name === 'Спринт 2')!.sprint!;
  await expectOk(
    await page.request.post(`${base}/sprints/${second.id}/start`, {
      headers,
      data: {
        goal: 'Довести уведомления до релиза',
        startDate: '2027-01-18',
        endDate: '2027-01-31',
      },
    }),
    'start the second sprint',
  );
  await expectOk(
    await page.request.patch(`${base}/issues/TKT-6`, { headers, data: { status: 'done' } }),
    'status of TKT-6',
  );
  await expectOk(
    await page.request.post(`${base}/sprints/${second.id}/complete`, {
      headers,
      data: { openIssuesTo: 'backlog' },
    }),
    'complete the second sprint',
  );
}

/** Two projects with active sprints and open issues of the signed-in user. */
async function seedHome(page: Page): Promise<Created> {
  const { org } = await seedM3Project(page, 'active');
  const headers = { Origin: APP_ORIGIN, 'X-Takt-Now': M3_NOW };
  await createProject(page, org, 'Мобильное приложение', 'MOB');
  const base = `${BACKEND_URL}/api/organizations/${org.id}/projects/MOB`;
  const me = (await (await page.request.get(`${BACKEND_URL}/api/me`)).json()) as { id: string };
  const ids: string[] = [];
  for (const spec of [
    { type: 'story', title: 'Экран входа в приложении', storyPoints: 5 },
    { type: 'bug', title: 'Приложение падает при повороте экрана', storyPoints: 3 },
  ]) {
    const response = await post(page.request, `/organizations/${org.id}/projects/MOB/issues`, spec);
    expect(response.status(), `issue "${spec.title}" was not created`).toBe(201);
    ids.push(((await response.json()) as { id: string }).id);
  }
  const dates = { startDate: '2027-01-04', endDate: '2027-01-15' };
  const created = await post(page.request, `/organizations/${org.id}/projects/MOB/sprints`, {
    name: 'Спринт 1',
    ...dates,
  });
  expect(created.status(), 'sprint of MOB was not created').toBe(201);
  const sprintId = ((await created.json()) as { id: string }).id;
  for (const [index, issueId] of ids.entries()) {
    await expectOk(
      await page.request.put(`${base}/issues/${issueId}/backlog-position`, {
        headers,
        data: { sprintId, afterIssueId: index === 0 ? null : ids[index - 1] },
      }),
      'move',
    );
  }
  await expectOk(
    await page.request.post(`${base}/sprints/${sprintId}/start`, {
      headers,
      data: { goal: 'Выпустить первую сборку', ...dates },
    }),
    'start the sprint of MOB',
  );
  await expectOk(
    await page.request.patch(`${base}/issues/MOB-1`, {
      headers,
      data: { status: 'done' },
    }),
    'status of MOB-1',
  );
  await expectOk(
    await page.request.patch(`${base}/issues/MOB-2`, {
      headers,
      data: { assigneeId: me.id, priority: 'urgent' },
    }),
    'assignee of MOB-2',
  );
  return org;
}

/**
 * Вера causes one notification of every kind for the signed-in user, and Глеб invites the user
 * to another organization.
 */
async function seedNotifications(page: Page): Promise<Created> {
  const project = await seedM2Project(page);
  const { org, veraApi } = project;
  const me = (await (await page.request.get(`${BACKEND_URL}/api/me`)).json()) as {
    id: string;
    email: string;
  };
  const issues = `/organizations/${org.id}/projects/TKT/issues`;
  const patch = async (api: APIRequestContext, key: string, data: unknown) =>
    expectOk(
      await api.patch(`${BACKEND_URL}/api${issues}/${key}`, {
        headers: { Origin: APP_ORIGIN },
        data,
      }),
      `change of ${key}`,
    );
  const comment = async (key: string, body: Doc) =>
    expectOk(await post(veraApi, `${issues}/${key}/comments`, { body }), `comment on ${key}`);

  await patch(page.request, 'TKT-4', { assigneeId: me.id });
  await patch(veraApi, 'TKT-4', { status: 'in_progress' });
  await comment('TKT-4', doc(paragraph(text('Проверил сборку, осталось подключить кэш.'))));
  await comment(
    'TKT-2',
    doc(
      paragraph(
        { type: 'mention', attrs: { id: me.id, label: 'Анна Смирнова' } },
        text(', посмотри критерии приёмки.'),
      ),
    ),
  );
  await patch(veraApi, 'TKT-3', { assigneeId: me.id });
  await veraApi.dispose();

  const owner = await otherUser('Глеб Фролов');
  await verify(owner.api, owner.email);
  const beta = await createOrg(owner.api, 'Beta');
  const invited = await post(owner.api, `/organizations/${beta.id}/invitations`, {
    emails: [me.email],
    role: 'member',
  });
  expect(invited.status(), 'invitation was not sent').toBe(201);
  await owner.api.dispose();
  return org;
}

/** Tuesday of the second week of the M4 sprints; the server and the browser both see it. */
const M4_NOW = '2027-01-12T09:00:00Z';
const M4_START = '2027-01-04T07:00:00Z';
const M4_DATES = { startDate: '2027-01-04', endDate: '2027-01-17' };
const FRIDAY = '2027-01-08T09:00:00Z';
const MONDAY = '2027-01-11T09:00:00Z';

/** Sends a request as `api` at the moment `at` of the product clock. */
async function sendAt(
  api: APIRequestContext,
  at: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  data: unknown,
) {
  const response = await api.fetch(`${BACKEND_URL}/api${path}`, {
    method,
    headers: { Origin: APP_ORIGIN, 'X-Takt-Now': at },
    data,
  });
  await expectOk(response, `${method} ${path}`);
  return response;
}

/** A project with a started sprint whose issues all exist since the first day. */
async function seedM4Project(
  page: Page,
  org: Created,
  project: { name: string; key: string },
  members: string[],
  issues: Array<{ type: string; title: string; storyPoints: number }>,
) {
  await createProject(page, org, project.name, project.key);
  const base = `/organizations/${org.id}/projects/${project.key}`;
  for (const membershipId of members) {
    await sendAt(page.request, M4_START, 'POST', `${base}/members`, {
      membershipId,
      role: 'member',
      scrumRole: 'developer',
    });
  }
  const created = await sendAt(page.request, M4_START, 'POST', `${base}/sprints`, {
    name: 'Спринт 1',
    ...M4_DATES,
  });
  const sprintId = ((await created.json()) as { id: string }).id;
  const ids: string[] = [];
  for (const issue of issues) {
    const response = await sendAt(page.request, M4_START, 'POST', `${base}/issues`, issue);
    const { id } = (await response.json()) as { id: string };
    await sendAt(page.request, M4_START, 'PUT', `${base}/issues/${id}/backlog-position`, {
      sprintId,
      afterIssueId: ids.at(-1) ?? null,
    });
    ids.push(id);
  }
  await sendAt(page.request, M4_START, 'POST', `${base}/sprints/${sprintId}/start`, {
    goal: project.key === 'TKT' ? 'Запустить онбординг' : 'Выпустить первую сборку',
    ...M4_DATES,
  });
  return {
    ids,
    sprintId,
    base,
    checkIns: `${base}/sprints/${sprintId}/check-ins`,
    change: (number: number, at: string, data: unknown) =>
      sendAt(page.request, at, 'PATCH', `${base}/issues/${project.key}-${number}`, data),
  };
}

/** A member of the organization who keeps their API context, to send check-ins. */
async function m4Member(page: Page, org: Created, name: string) {
  const member = await otherUser(name);
  await verify(member.api, member.email);
  await post(page.request, `/organizations/${org.id}/invitations`, {
    emails: [member.email],
    role: 'member',
  });
  const incoming = await member.api.get(`${BACKEND_URL}/api/me/invitations`);
  const [first] = (await incoming.json()) as Array<{ id: string }>;
  await expectOk(await post(member.api, `/me/invitations/${first!.id}/accept`), 'accept');
  const list = await page.request.get(`${BACKEND_URL}/api/organizations/${org.id}/members`);
  const members = (await list.json()) as Array<{ membershipId: string; email: string }>;
  const { membershipId } = members.find((item) => item.email === member.email)!;
  return { api: member.api, membershipId };
}

function checkIn(
  doneText: string,
  planText: string,
  confidence: number,
  blockersText: string | null = null,
  linkedIssueIds: string[] = [],
) {
  return { doneText, planText, confidence, blockersText, linkedIssueIds };
}

/**
 * Two active sprints on the second Tuesday. TKT goes well and the signed-in user has checked in
 * with a blocked issue. MOB has nothing done and the user has not checked in there.
 * The browser gets the same time as the server. Both sprints have daily snapshots of the past
 * working days, except 7 January.
 */
async function seedM4(page: Page) {
  const org = await ownOrganization(page);
  const timezone = await page.request.patch(`${BACKEND_URL}/api/organizations/${org.id}`, {
    headers: { Origin: APP_ORIGIN },
    data: { timezone: 'Europe/Moscow' },
  });
  await expectOk(timezone, 'timezone');
  const boris = await m4Member(page, org, 'Борис Орлов');
  const vera = await m4Member(page, org, 'Вера Крылова');
  const dmitry = await m4Member(page, org, 'Дмитрий Лебедев');

  const takt = await seedM4Project(
    page,
    org,
    { name: 'Takt', key: 'TKT' },
    [boris.membershipId, vera.membershipId, dmitry.membershipId],
    [
      { type: 'story', title: 'Форма входа', storyPoints: 8 },
      { type: 'story', title: 'Участники проекта', storyPoints: 5 },
      { type: 'task', title: 'Настроить CI', storyPoints: 5 },
      { type: 'bug', title: 'Падает экспорт', storyPoints: 2 },
      { type: 'task', title: 'Получить ключи от хостинга', storyPoints: 3 },
      { type: 'task', title: 'Обновить README', storyPoints: 2 },
      { type: 'story', title: 'Уведомления по почте', storyPoints: 3 },
    ],
  );
  await takt.change(1, FRIDAY, { status: 'done' });
  await takt.change(2, MONDAY, { status: 'done' });
  await takt.change(3, MONDAY, { status: 'done' });
  for (const number of [4, 6, 7]) await takt.change(number, MONDAY, { status: 'in_progress' });
  await takt.change(5, MONDAY, { status: 'review' });

  const mobile = await seedM4Project(
    page,
    org,
    { name: 'Мобильное приложение', key: 'MOB' },
    [boris.membershipId, vera.membershipId],
    [
      { type: 'story', title: 'Экран входа в приложении', storyPoints: 8 },
      { type: 'bug', title: 'Приложение падает при повороте экрана', storyPoints: 5 },
      { type: 'story', title: 'Офлайн-режим', storyPoints: 13 },
    ],
  );
  for (const number of [1, 2]) await mobile.change(number, M4_START, { status: 'in_progress' });

  await sendAt(
    boris.api,
    FRIDAY,
    'POST',
    takt.checkIns,
    checkIn('Сверстал форму входа', 'Проверки полей', 4),
  );
  await sendAt(
    vera.api,
    MONDAY,
    'POST',
    takt.checkIns,
    checkIn('Описала API участников', 'Права Viewer', 5),
  );
  await sendAt(
    boris.api,
    M4_NOW,
    'POST',
    takt.checkIns,
    checkIn('TKT-2 Участники проекта (Готово)', 'Разобрать ошибку экспорта', 5),
  );
  await sendAt(
    vera.api,
    M4_NOW,
    'POST',
    takt.checkIns,
    checkIn('Настроила CI', 'Обновить README', 4),
  );
  await sendAt(
    page.request,
    M4_NOW,
    'POST',
    takt.checkIns,
    checkIn('Проверила сборку', 'Подключить хостинг', 4, 'Нет ключей от хостинга', [takt.ids[4]!]),
  );
  for (const [member, done] of [
    [boris, 'Разбирался с падением при повороте'],
    [vera, 'Ждала макеты офлайн-режима'],
  ] as const) {
    await sendAt(
      member.api,
      M4_NOW,
      'POST',
      mobile.checkIns,
      checkIn(done, 'Продолжить', 2, 'Нет тестового устройства'),
    );
  }
  await Promise.all([boris, vera, dmitry].map((member) => member.api.dispose()));

  // No API creates snapshots of past days: the backend takes one only at 18:00 of the real time.
  const days = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-08', '2027-01-11'];
  for (const [sprintId, scores] of [
    [takt.sprintId, [100, 94, 86, 81, 90]],
    [mobile.sprintId, [100, 82, 68, 51, 40]],
  ] as const) {
    await insertPulseSnapshots(
      { organizationId: org.id, sprintId },
      days.map((date, index) => ({ date, score: scores[index]! })),
    );
  }

  await page.setExtraHTTPHeaders({ 'X-Takt-Now': M4_NOW });
  await page.clock.setFixedTime(new Date(M4_NOW));
  return { org, takt };
}

/** Completes a sprint of TKT at `M4_NOW`, so the server keeps its final Pulse. */
async function completeM4Sprint(page: Page, base: string, sprintId: string) {
  await sendAt(page.request, M4_NOW, 'POST', `${base}/sprints/${sprintId}/complete`, {
    openIssuesTo: 'next_sprint',
    newSprintName: 'Спринт 3',
  });
}

/** Opens a sprint page of M4 and waits for the Pulse in the expected zone and the digest. */
async function openM4Sprint(page: Page, path: string, zone: string) {
  const { org } = await seedM4(page);
  const resolved = path.replace(':orgSlug', org.slug);
  await page.goto(resolved);
  await expect(page.getByRole('region', { name: 'Пульс спринта' }).getByText(zone)).toBeVisible();
  await expect(page.getByRole('region', { name: 'Дайджест команды' })).toContainText(
    'Прошли чек-ин',
  );
  return `${resolved}#shot`;
}

/** Wednesday of the second week of "Спринт 5", the active sprint of the M5 screens. */
const M5_NOW = '2027-03-10T09:00:00Z';

/**
 * Project TKT with four completed sprints and the active "Спринт 5". "Спринт 4" and "Спринт 5"
 * have scope changes on several days, so the report and the burndown have something to show.
 * Requests go in the order of their server time.
 */
async function seedM5(page: Page) {
  const org = await ownOrganization(page);
  await expectOk(
    await page.request.patch(`${BACKEND_URL}/api/organizations/${org.id}`, {
      headers: { Origin: APP_ORIGIN },
      data: { timezone: 'Europe/Moscow' },
    }),
    'timezone',
  );
  await createProject(page, org, 'Takt', 'TKT');
  const base = `/organizations/${org.id}/projects/TKT`;

  const issue = async (at: string, title: string, storyPoints: number) => {
    const data = { type: 'task', title, storyPoints };
    const response = await sendAt(page.request, at, 'POST', `${base}/issues`, data);
    return (await response.json()) as { id: string; key: string };
  };
  type Issue = Awaited<ReturnType<typeof issue>>;
  const move = (at: string, item: Issue, sprintId: string | null) =>
    sendAt(page.request, at, 'PUT', `${base}/issues/${item.id}/backlog-position`, {
      sprintId,
      afterIssueId: null,
    });
  const change = (at: string, item: Issue, data: unknown) =>
    sendAt(page.request, at, 'PATCH', `${base}/issues/${item.key}`, data);
  const sprint = async (at: string, name: string, startDate: string, endDate: string) => {
    const data = { name, startDate, endDate };
    const response = await sendAt(page.request, at, 'POST', `${base}/sprints`, data);
    return { id: ((await response.json()) as { id: string }).id, startDate, endDate };
  };
  type Sprint = Awaited<ReturnType<typeof sprint>>;
  const start = (at: string, { id, startDate, endDate }: Sprint, goal: string) =>
    sendAt(page.request, at, 'POST', `${base}/sprints/${id}/start`, { goal, startDate, endDate });
  const complete = (at: string, { id }: Sprint) =>
    sendAt(page.request, at, 'POST', `${base}/sprints/${id}/complete`, {
      openIssuesTo: 'backlog',
    });
  /** A sprint where everything happens on its first and its last day. */
  const shortSprint = async (
    name: string,
    startDate: string,
    endDate: string,
    done: number[],
    left: number[],
  ) => {
    const first = `${startDate}T07:00:00Z`;
    const created = await sprint(first, name, startDate, endDate);
    const items: Issue[] = [];
    for (const [index, points] of [...done, ...left].entries()) {
      const item = await issue(first, `${name}: задача ${index + 1}`, points);
      await move(first, item, created.id);
      items.push(item);
    }
    await start(first, created, `Цель: ${name}`);
    for (const item of items.slice(0, done.length)) {
      await change(`${endDate}T12:00:00Z`, item, { status: 'done' });
    }
    await complete(`${endDate}T13:00:00Z`, created);
  };

  await shortSprint('Спринт 1', '2027-01-04', '2027-01-15', [5, 8], [5, 3]);
  await shortSprint('Спринт 2', '2027-01-18', '2027-01-29', [8, 5, 5, 3], []);
  await shortSprint('Спринт 3', '2027-02-01', '2027-02-12', [13, 5, 3], [2]);

  const sprint4 = await sprint('2027-02-15T07:00:00Z', 'Спринт 4', '2027-02-15', '2027-02-26');
  const report: Issue[] = [];
  for (const [title, points] of [
    ['Форма входа', 5],
    ['Участники проекта', 8],
    ['Настроить CI', 3],
    ['Падает экспорт', 2],
    ['Обновить README', 1],
  ] as const) {
    const item = await issue('2027-02-15T07:00:00Z', title, points);
    await move('2027-02-15T07:00:00Z', item, sprint4.id);
    report.push(item);
  }
  await start('2027-02-15T08:00:00Z', sprint4, 'Запустить онбординг');
  await change('2027-02-16T12:00:00Z', report[0]!, { status: 'done' });
  const hotfix = await issue('2027-02-17T09:00:00Z', 'Падает вход по ссылке', 3);
  await move('2027-02-17T09:00:00Z', hotfix, sprint4.id);
  await change('2027-02-18T09:00:00Z', report[1]!, { storyPoints: 13 });
  await move('2027-02-19T09:00:00Z', report[4]!, null);
  await change('2027-02-22T12:00:00Z', report[2]!, { status: 'done' });
  await change('2027-02-24T12:00:00Z', hotfix, { status: 'done' });
  await complete('2027-02-26T13:00:00Z', sprint4);

  const first = '2027-03-01T07:00:00Z';
  const sprint5 = await sprint(first, 'Спринт 5', '2027-03-01', '2027-03-12');
  const work: Issue[] = [];
  for (const [title, points] of [
    ['Уведомления по почте', 8],
    ['Фильтры бэклога', 5],
    ['Экспорт отчёта', 5],
    ['Права Viewer', 3],
    ['Тёмная тема писем', 3],
    ['Получить ключи от хостинга', 2],
  ] as const) {
    const item = await issue(first, title, points);
    await move(first, item, sprint5.id);
    work.push(item);
  }
  await start('2027-03-01T08:00:00Z', sprint5, 'Выпустить уведомления');
  await change('2027-03-02T12:00:00Z', work[1]!, { status: 'done' });
  const urgent = await issue('2027-03-03T09:00:00Z', 'Срочно: письма уходят дважды', 5);
  await move('2027-03-03T09:00:00Z', urgent, sprint5.id);
  await change('2027-03-04T12:00:00Z', work[3]!, { status: 'done' });
  await change('2027-03-05T09:00:00Z', work[0]!, { storyPoints: 13 });
  await move('2027-03-08T09:00:00Z', work[4]!, null);
  await change('2027-03-08T12:00:00Z', urgent, { status: 'done' });
  await change('2027-03-09T12:00:00Z', work[2]!, { status: 'done' });

  await page.setExtraHTTPHeaders({ 'X-Takt-Now': M5_NOW });
  await page.clock.setFixedTime(new Date(M5_NOW));
  return { org, base, issue, move, sprint };
}

/** Seeds M5 and opens `path` with the organization filled in, once `loaded` is visible. */
async function openM5(page: Page, path: string, loaded: (page: Page) => Locator) {
  const { org } = await seedM5(page);
  return openLoaded(page, path.replace(':orgSlug', org.slug), loaded(page));
}

/** Seeds M5, plans "Спринт 6" with one issue and opens `path` once `loaded` is visible. */
async function openM5Planned(page: Page, path: string, loaded: Locator) {
  const { org, issue, move, sprint } = await seedM5(page);
  const planned = await sprint(M5_NOW, 'Спринт 6', '2027-03-15', '2027-03-26');
  await move(M5_NOW, await issue(M5_NOW, 'Дайджест по пятницам', 8), planned.id);
  return openLoaded(page, path.replace(':orgSlug', org.slug), loaded);
}

/** A moment of January 2049, at 12:00 in Moscow. The year keeps the daily snapshot job away. */
const retroDay = (day: number, minutes = 0) =>
  new Date(Date.UTC(2049, 0, day, 9, minutes)).toISOString();

/** Monday after the completed sprint of the retro screens. */
const RETRO_NOW = retroDay(18);

/**
 * Project TKT with a completed "Спринт 1" that has snapshots, check-ins of three people, a
 * stalled issue, blocks, scope changes and retro cards of three authors.
 * With `quiet`, the sprint starts and ends on one day and has none of these facts.
 */
async function seedRetro(page: Page, { quiet = false } = {}): Promise<Created> {
  const org = await ownOrganization(page);
  await expectOk(
    await page.request.patch(`${BACKEND_URL}/api/organizations/${org.id}`, {
      headers: { Origin: APP_ORIGIN },
      data: { timezone: 'Europe/Moscow' },
    }),
    'timezone',
  );
  await createProject(page, org, 'Takt', 'TKT');
  const base = `/organizations/${org.id}/projects/TKT`;
  const boris = await m4Member(page, org, 'Борис Орлов');
  const vera = await m4Member(page, org, 'Вера Крылова');
  for (const { membershipId } of [boris, vera]) {
    await sendAt(page.request, retroDay(4), 'POST', `${base}/members`, {
      membershipId,
      role: 'member',
      scrumRole: 'developer',
    });
  }

  const dates = { startDate: '2049-01-04', endDate: '2049-01-17' };
  const created = await sendAt(page.request, retroDay(4), 'POST', `${base}/sprints`, {
    name: 'Спринт 1',
    ...dates,
  });
  const sprintId = ((await created.json()) as { id: string }).id;
  const issue = async (at: string, title: string, storyPoints: number) => {
    const data = { type: 'task', title, storyPoints };
    const response = await sendAt(page.request, at, 'POST', `${base}/issues`, data);
    return (await response.json()) as { id: string; key: string };
  };
  type Issue = Awaited<ReturnType<typeof issue>>;
  const move = (at: string, item: Issue, target: string | null) =>
    sendAt(page.request, at, 'PUT', `${base}/issues/${item.id}/backlog-position`, {
      sprintId: target,
      afterIssueId: null,
    });
  const change = (at: string, item: Issue, data: unknown) =>
    sendAt(page.request, at, 'PATCH', `${base}/issues/${item.key}`, data);

  const work: Issue[] = [];
  for (const [title, points] of [
    ['Форма входа', 8],
    ['Участники проекта', 5],
    ['Настроить CI', 5],
    ['Падает экспорт', 3],
    ['Получить ключи от хостинга', 2],
    ['Обновить README', 1],
  ] as const) {
    const item = await issue(retroDay(4), title, points);
    await move(retroDay(4), item, sprintId);
    work.push(item);
  }
  await sendAt(page.request, retroDay(4, 1), 'POST', `${base}/sprints/${sprintId}/start`, {
    goal: 'Запустить онбординг',
    ...dates,
  });
  const complete = (at: string) =>
    sendAt(page.request, at, 'POST', `${base}/sprints/${sprintId}/complete`, {
      openIssuesTo: 'backlog',
    });

  if (quiet) {
    for (const item of work.slice(0, 3)) await change(retroDay(4, 2), item, { status: 'done' });
    await complete(retroDay(4, 3));
  } else {
    const [login, members, ci, exportBug, keys, readme] = work as [
      Issue,
      Issue,
      Issue,
      Issue,
      Issue,
      Issue,
    ];
    const sendCheckIn = (api: APIRequestContext, day: number, confidence: number) =>
      sendAt(
        api,
        retroDay(day, 30),
        'POST',
        `${base}/sprints/${sprintId}/check-ins`,
        checkIn('Сделал по плану', 'Продолжить', confidence),
      );
    const block = (day: number, item: Issue, reason: string) =>
      sendAt(page.request, retroDay(day), 'PUT', `${base}/issues/${item.key}/blocker`, {
        reason,
        blockingIssueId: null,
      });
    const unblock = (day: number, item: Issue) =>
      sendAt(
        page.request,
        retroDay(day),
        'DELETE',
        `${base}/issues/${item.key}/blocker`,
        undefined,
      );

    await change(retroDay(4, 2), login, { status: 'in_progress' });
    for (const [day, mine, his, hers] of [
      [5, 5, 4, 4],
      [6, 4, 4, 3],
      [7, 3, 3, 3],
      [8, 3, 2, 3],
      [11, 3, 3, 4],
      [12, 4, 4, 4],
      [13, 4, 4, 5],
      [15, 4, 5, 4],
    ] as const) {
      await sendCheckIn(page.request, day, mine);
      await sendCheckIn(boris.api, day, his);
      await sendCheckIn(vera.api, day, hers);
    }
    await block(5, keys, 'Ждём ответ хостинга');
    await change(retroDay(6), members, { status: 'done' });
    await block(7, exportBug, 'Нет тестовых данных');
    await unblock(11, exportBug);
    await unblock(12, keys);
    const hotfix = await issue(retroDay(8), 'Падает вход по ссылке', 3);
    await move(retroDay(8, 1), hotfix, sprintId);
    await move(retroDay(11), readme, null);
    await change(retroDay(12, 1), ci, { storyPoints: 8 });
    await change(retroDay(13), hotfix, { status: 'done' });
    await change(retroDay(14), login, { status: 'done' });
    await change(retroDay(15), ci, { status: 'done' });
    await complete(retroDay(15, 60));
    // There is no snapshot of 8 January, so the cardiogram has a gap.
    await insertPulseSnapshots(
      { organizationId: org.id, sprintId },
      [
        [4, 100],
        [5, 92],
        [6, 84],
        [7, 66],
        [11, 58],
        [12, 71],
        [13, 80],
        [14, 86],
      ].map(([day, score]) => ({
        date: `2049-01-${String(day).padStart(2, '0')}`,
        score: score!,
      })),
    );

    const cards = `${base}/sprints/1/retro/cards`;
    for (const [api, column, cardText] of [
      [page.request, 'went_well', 'Договорились о критериях приёмки до старта'],
      [boris.api, 'went_well', 'Исправление входа сделали в тот же спринт'],
      [vera.api, 'went_wrong', 'Ключи от хостинга ждали больше недели'],
      [boris.api, 'went_wrong', 'Задача про форму входа долго висела в работе'],
      [vera.api, 'try_next', 'Просить доступы на планировании'],
      [page.request, 'try_next', 'Дробить задачи крупнее 5 SP'],
    ] as const) {
      await sendAt(api, RETRO_NOW, 'POST', cards, { column, text: cardText });
    }
  }
  await Promise.all([boris, vera].map((member) => member.api.dispose()));

  await page.setExtraHTTPHeaders({ 'X-Takt-Now': RETRO_NOW });
  await page.clock.setFixedTime(new Date(RETRO_NOW));
  return org;
}

/** Opens a page of the retro seed and waits until every locator of `loaded` is visible. */
async function openRetro(
  page: Page,
  path: string,
  loaded: Locator[],
  options?: { quiet: boolean },
) {
  const org = await seedRetro(page, options);
  const resolved = path.replace(':orgSlug', org.slug);
  await page.goto(resolved);
  for (const locator of loaded) await expect(locator.first()).toBeVisible();
  return `${resolved}#shot`;
}

/** Setups by name, referenced from the `setup` field of a route in the routes file. */
/**
 * Signs in as the Owner of the demo organization. The demo must be loaded with `pnpm seed:demo`
 * before the run: the desktop and mobile projects run in parallel and must not reload it.
 */
async function signInToDemo(page: Page) {
  await expectOk(await post(page.request, '/auth/sign-in/email', OLEG), 'sign-in to the demo');
}

export const screenshotSetups: Record<string, ScreenshotSetup> = {
  /** Signed-in user with a pending invitation from another organization. */
  'incoming-invitation': async (page, path) => {
    await verify(page.request, await currentEmail(page));
    await inviteFromAnotherOwner(await currentEmail(page));
    return path;
  },

  /** Owner of a fresh organization; `:orgSlug` in the path is replaced with its slug. */
  org: async (page, path) => {
    const org = await ownOrganization(page);
    return path.replace(':orgSlug', org.slug);
  },

  /** Owner of an organization with two members and two pending invitations. */
  'org-with-team': async (page, path) => {
    const org = await ownOrganization(page);
    for (const name of ['Вера Крылова', 'Дмитрий Лебедев']) {
      const member = await otherUser(name);
      await verify(member.api, member.email);
      await post(page.request, `/organizations/${org.id}/invitations`, {
        emails: [member.email],
        role: name.startsWith('Вера') ? 'admin' : 'member',
      });
      const incoming = await member.api.get(`${BACKEND_URL}/api/me/invitations`);
      const [first] = (await incoming.json()) as Array<{ id: string }>;
      const accepted = await post(member.api, `/me/invitations/${first!.id}/accept`);
      expect(accepted.ok(), 'invitation was not accepted').toBe(true);
      await member.api.dispose();
    }
    await post(page.request, `/organizations/${org.id}/invitations`, {
      emails: [
        `elena-${randomUUID().slice(0, 6)}@example.com`,
        `igor-${randomUUID().slice(0, 6)}@example.com`,
      ],
      role: 'member',
    });
    return path.replace(':orgSlug', org.slug);
  },

  /** Guest opens the link of a pending invitation; the path is `/invite/:token`. */
  'invite-link': async (_page, path) => {
    const link = await inviteFromAnotherOwner(`vera-${randomUUID().slice(0, 8)}@example.com`);
    return path.replace(':token', new URL(link).pathname.split('/').pop()!);
  },

  /** Guest opens sign-up from an invitation; the path is `/signup?invite=:token`. */
  'signup-invite': async (_page, path) => {
    const link = await inviteFromAnotherOwner(`vera-${randomUUID().slice(0, 8)}@example.com`);
    return path.replace(':token', new URL(link).pathname.split('/').pop()!);
  },
  /** Owner with three projects; `:orgSlug` in the path is replaced with the organization slug. */
  'projects-list': async (page, path) => {
    const org = await ownOrganization(page);
    await createProject(page, org, 'Takt', 'TKT');
    await createProject(page, org, 'Мобильное приложение', 'MOB');
    await createProject(page, org, 'Сайт компании', 'WEB');
    return path.replace(':orgSlug', org.slug);
  },

  /** Project TKT with a mixed backlog; the path uses `:orgSlug`. */
  backlog: async (page, path) => {
    const org = await ownOrganization(page);
    await createProject(page, org, 'Takt', 'TKT');
    await createIssues(page, org, 'TKT', [
      { type: 'epic', title: 'Управление проектами' },
      { type: 'story', title: 'Создание проекта', storyPoints: 5 },
      { type: 'story', title: 'Участники проекта', storyPoints: 8 },
      { type: 'task', title: 'Настроить CI', storyPoints: 3 },
      { type: 'bug', title: 'Падает вход по ссылке', storyPoints: 2 },
      { type: 'task', title: 'Обновить README', storyPoints: 1 },
    ]);
    return openLoaded(page, path.replace(':orgSlug', org.slug), page.getByText('Обновить README'));
  },

  /** Project TKT with two extra members; the path uses `:orgSlug`. */
  'project-settings': async (page, path) => {
    const org = await ownOrganization(page);
    await createProject(page, org, 'Takt', 'TKT');
    const roles = [
      ['Вера Крылова', 'member', 'developer'],
      ['Дмитрий Лебедев', 'viewer', null],
    ] as const;
    for (const [name, role, scrumRole] of roles) {
      const membershipId = await addOrgMember(page, org, name);
      const added = await post(page.request, `/organizations/${org.id}/projects/TKT/members`, {
        membershipId,
        role,
        scrumRole,
      });
      expect(added.ok(), 'project member was not added').toBe(true);
    }
    return openLoaded(page, path.replace(':orgSlug', org.slug), page.getByText('Дмитрий Лебедев'));
  },

  /** Backlog with ranking handles: the last issue is moved to the top; the path uses `:orgSlug`. */
  'backlog-ranked': async (page, path) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    const response = await page.request.put(
      `${BACKEND_URL}/api/organizations/${project.org.id}/projects/TKT/issues/${project.ids[4]}/backlog-position`,
      { headers: { Origin: APP_ORIGIN }, data: { afterIssueId: project.ids[0] } },
    );
    await expectOk(response, 'move');
    return openLoaded(
      page,
      path.replace(':orgSlug', project.org.slug),
      page.getByText('Получить ключи от хостинга'),
    );
  },

  /** Backlog where TKT-4 is blocked by TKT-6; the path uses `:orgSlug`. */
  'backlog-blocked': async (page, path) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    const response = await page.request.put(
      `${BACKEND_URL}/api/organizations/${project.org.id}/projects/TKT/issues/TKT-4/blocker`,
      {
        headers: { Origin: APP_ORIGIN },
        data: { reason: 'Нужны ключи от хостинга', blockingIssueId: project.ids[5] },
      },
    );
    await expectOk(response, 'block');
    return openLoaded(
      page,
      path.replace(':orgSlug', project.org.slug),
      page.getByLabel(/^Заблокировано/).first(),
    );
  },

  /** Card of TKT-3 over the backlog with every field filled; the path uses `:orgSlug`. */
  'issue-card': async (page) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    await fillCard(page, project);
    return openCard(page, project, 'Участники проекта');
  },

  /** Comments tab of TKT-3: one comment from Вера with a mention and one from the owner. */
  'issue-comments': async (page) => {
    const project = await seedM2Project(page);
    await fillCard(page, project);
    const url = `/organizations/${project.org.id}/projects/TKT/issues/TKT-3/comments`;
    await expectOk(
      await post(project.veraApi, url, {
        body: doc(paragraph(text('Начала работу, API участников готов.'))),
      }),
      'comment from member',
    );
    await project.veraApi.dispose();
    await expectOk(
      await post(page.request, url, {
        body: doc(
          paragraph(
            text('Отлично, '),
            { type: 'mention', attrs: { id: project.veraUserId, label: 'Вера Крылова' } },
            text(', проверь права Viewer перед ревью.'),
          ),
        ),
      }),
      'comment with mention',
    );
    const resolved = await openCard(page, project, 'Начала работу, API участников готов.');
    await expect(page.getByRole('dialog').getByText('проверь права Viewer')).toBeVisible();
    await scrollCardToEnd(page);
    return resolved;
  },

  /** History tab of TKT-3 after several changes. */
  'issue-history': async (page) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    await fillCard(page, project);
    const resolved = await openCard(page, project, 'Участники проекта');
    await page.getByRole('dialog').getByRole('tab', { name: 'История' }).click();
    await expect(page.getByRole('dialog').getByText('Задача создана')).toBeVisible();
    await scrollCardToEnd(page);
    return resolved;
  },

  /** Card of the blocked TKT-3 with the banner, the reason and the blocking issue. */
  'issue-blocked': async (page) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    await fillCard(page, project);
    const response = await page.request.put(
      `${BACKEND_URL}/api/organizations/${project.org.id}/projects/TKT/issues/TKT-3/blocker`,
      {
        headers: { Origin: APP_ORIGIN },
        data: { reason: 'Нужны ключи от хостинга', blockingIssueId: project.ids[5] },
      },
    );
    await expectOk(response, 'block');
    return openCard(page, project, 'Нужны ключи от хостинга');
  },

  /** Backlog with the filter "Story + Bug" and a title query; the path uses `:orgSlug`. */
  'backlog-filtered': async (page, path) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    const base = path.replace(':orgSlug', project.org.slug);
    const resolved = await openLoaded(
      page,
      `${base}?type=story&type=bug`,
      page.getByText('Создание проекта'),
    );
    await expect(
      page.getByRole('region', { name: 'Бэклог' }).getByText(/ из \d+ задач/),
    ).toBeVisible();
    return resolved;
  },

  /** Backlog with the header search open and its results listed; the path uses `:orgSlug`. */
  'search-results': async (page, path) => {
    const project = await seedM2Project(page);
    await project.veraApi.dispose();
    const resolved = await openLoaded(
      page,
      path.replace(':orgSlug', project.org.slug),
      page.getByText('Получить ключи от хостинга'),
    );
    const size = page.viewportSize();
    if (size && size.width < 768) {
      await page.getByRole('button', { name: 'Поиск задач' }).click();
    }
    await page.getByRole('combobox', { name: 'Поиск задач' }).fill('проект');
    await expect(page.getByRole('option', { name: /TKT-/ }).first()).toBeVisible();
    return resolved;
  },

  /** Owner of a fresh organization on the first-project onboarding step. */
  'onboarding-project': async (page, path) => {
    const org = await ownOrganization(page);
    return path.replace(':orgSlug', org.slug);
  },

  /** Backlog with an active sprint, a planned sprint and the backlog section; the path uses `:orgSlug`. */
  'backlog-sprints': async (page, path) => {
    const { org } = await seedSprints(page);
    return openLoaded(page, path.replace(':orgSlug', org.slug), page.getByText('Спринт 2'));
  },

  /** Board of the active sprint with cards in every column; the path uses `:orgSlug`. */
  'sprint-board': async (page, path) => {
    const { org } = await seedSprints(page);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByText('Запустить онбординг'),
    );
  },

  /** Board of the active sprint in the middle of its dates; the path uses `:orgSlug`. */
  'm3-board': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'active');
    return openLoaded(page, resolve(path), page.getByText('Запустить онбординг'));
  },

  /** Board filtered to the issues of the signed-in user; the path uses `:orgSlug`. */
  'm3-board-filtered': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'active');
    await page.goto(resolve(path));
    await page.getByRole('button', { name: 'Только мои' }).click();
    await expect(page).toHaveURL(/assignee=/);
    await expect(page.getByRole('button', { name: /TKT-2/ })).toHaveCount(0);
    const url = new URL(page.url());
    return `${url.pathname}${url.search}#shot`;
  },

  /** Board of a project without an active sprint; the path uses `:orgSlug`. */
  'm3-board-empty': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'planned');
    return openLoaded(page, resolve(path), page.getByText('Нет активного спринта'));
  },

  /** Issue panel over the board; the path uses `:orgSlug`. */
  'm3-board-card': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'active');
    const resolved = resolve(path);
    await page.goto(resolved);
    await expect(page.getByRole('dialog').getByText('Форма входа').first()).toBeVisible();
    return `${resolved}#shot`;
  },

  /** Page of the planned "Спринт 1" with the readiness checklist; the path uses `:orgSlug`. */
  'm3-sprint-planned': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'planned');
    return openLoaded(page, resolve(path), page.getByText('Готовность спринта'));
  },

  /** Page of the active sprint with progress and scope changes; the path uses `:orgSlug`. */
  'm3-sprint-active': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'active');
    await page.goto(resolve(path));
    await expect(page.getByText('Изменения скоупа')).toBeVisible();
    // `sprints/active` redirects to the number of the sprint. Return the final address,
    // otherwise the capture reloads the redirect and shoots the skeleton.
    return `${new URL(page.url()).pathname}#shot`;
  },

  /** Page of the completed "Спринт 1"; the path uses `:orgSlug`. */
  'm3-sprint-completed': async (page, path) => {
    const { org, path: resolve } = await seedM3Project(page, 'active');
    await completeFirstSprint(page, org);
    return openLoaded(page, resolve(path), page.getByText('Завершён', { exact: true }));
  },

  /** Planned "Спринт 2" after a completion, so the checklist has the velocity item. */
  'm3-sprint-velocity': async (page, path) => {
    const { org, path: resolve } = await seedM3Project(page, 'active');
    await completeFirstSprint(page, org);
    return openLoaded(page, resolve(path), page.getByText('Сумма SP в пределах velocity'));
  },

  /** Completion dialog opened from the board; the path uses `:orgSlug`. */
  'm3-complete-dialog': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'active');
    const resolved = resolve(path);
    await page.goto(resolved);
    await page.getByRole('button', { name: 'Завершить спринт' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('radio').first()).toBeVisible();
    // The capture spec waits for the main landmark, which a modal dialog hides from the
    // accessibility tree. Removing the attribute does not change the picture.
    await page.evaluate(() => {
      for (let node = document.querySelector('main'); node; node = node.parentElement) {
        node.removeAttribute('aria-hidden');
      }
    });
    return `${resolved}#shot`;
  },

  /** History with two completed sprints; the path uses `:orgSlug`. */
  'm3-history': async (page, path) => {
    const { org, path: resolve } = await seedM3Project(page, 'active');
    await completeFirstSprint(page, org);
    await completeSecondSprint(page, org);
    return openLoaded(page, resolve(path), page.getByRole('link', { name: 'Спринт 2' }));
  },

  /** History while the first sprint runs, so none is completed; the path uses `:orgSlug`. */
  'm3-history-empty': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'active');
    return openLoaded(page, resolve(path), page.getByText('Завершённых спринтов пока нет'));
  },

  /** `sprints/active` without an active sprint, with the history link; the path uses `:orgSlug`. */
  'm3-no-active-sprint': async (page, path) => {
    const { path: resolve } = await seedM3Project(page, 'planned');
    return openLoaded(page, resolve(path), page.getByRole('link', { name: 'История спринтов' }));
  },

  /** Organization home with issues and two active sprints; the path uses `:orgSlug`. */
  'm3-home': async (page, path) => {
    const org = await seedHome(page);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByRole('link', { name: /MOB.*Спринт 1/ }),
    );
  },

  /** Home of an organization without projects; the path uses `:orgSlug`. */
  'm3-home-empty': async (page, path) => {
    const org = await ownOrganization(page);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByText('Создайте первый проект'),
    );
  },

  /** Home with the notification center open; the path uses `:orgSlug`. */
  'm3-notifications': async (page, path) => {
    const org = await seedNotifications(page);
    const resolved = path.replace(':orgSlug', org.slug);
    await page.goto(resolved);
    await expect(page.getByRole('main').getByRole('link', { name: /TKT-4/ })).toBeVisible();
    await page
      .getByRole('banner')
      .getByRole('button', { name: /^Уведомления/ })
      .click();
    await expect(page.getByRole('dialog').getByText('назначает вам задачу')).toBeVisible();
    await expect(page.getByRole('dialog').getByText('приглашает вас в Beta')).toBeVisible();
    // A hash change keeps the document, so the center stays open for the capture.
    return `${resolved}#shot`;
  },

  /** Home with one sprint checked in and one with the check-in button; the path uses `:orgSlug`. */
  'm4-home': async (page, path) => {
    const { org } = await seedM4(page);
    const resolved = path.replace(':orgSlug', org.slug);
    await page.goto(resolved);
    await expect(page.getByText('Чек-ин пройден')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Чек-ин/ })).toBeVisible();
    return `${resolved}#shot`;
  },

  /** Healthy sprint with «Мой чек-ин» and the digest; the path uses `:orgSlug`. */
  'm4-sprint-steady': (page, path) => openM4Sprint(page, path, 'Ровный ритм'),

  /** Sprint behind the plan, before the check-in of the user; the path uses `:orgSlug`. */
  'm4-sprint-arrhythmia': (page, path) => openM4Sprint(page, path, 'Аритмия'),

  /** Board of the healthy sprint with the Pulse widget in its head; the path uses `:orgSlug`. */
  'm4-board': async (page, path) => {
    const { org } = await seedM4(page);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByRole('link', { name: /^Пульс спринта/ }),
    );
  },

  /**
   * Board where the cards stand in work for 3, 4 and 5 working days, and the oldest one is also
   * blocked; the path uses `:orgSlug`.
   */
  'm4-board-aging': async (page, path) => {
    const org = await ownOrganization(page);
    const takt = await seedM4Project(
      page,
      org,
      { name: 'Takt', key: 'TKT' },
      [],
      [
        { type: 'story', title: 'Форма входа', storyPoints: 5 },
        { type: 'story', title: 'Участники проекта', storyPoints: 8 },
        { type: 'task', title: 'Настроить CI', storyPoints: 3 },
        { type: 'bug', title: 'Падает экспорт', storyPoints: 2 },
        { type: 'task', title: 'Обновить README', storyPoints: 1 },
      ],
    );
    // On Tuesday the 12th these are 5, 4, 3 and 1 working days without a status change.
    await takt.change(1, '2027-01-05T09:00:00Z', { status: 'in_progress' });
    await takt.change(2, '2027-01-06T09:00:00Z', { status: 'in_progress' });
    await takt.change(3, '2027-01-07T09:00:00Z', { status: 'review' });
    await takt.change(4, MONDAY, { status: 'in_progress' });
    await sendAt(page.request, MONDAY, 'PUT', `${takt.base}/issues/TKT-1/blocker`, {
      reason: 'Нет ключей от хостинга',
      blockingIssueId: null,
    });
    await page.setExtraHTTPHeaders({ 'X-Takt-Now': M4_NOW });
    await page.clock.setFixedTime(new Date(M4_NOW));

    const resolved = path.replace(':orgSlug', org.slug);
    await page.goto(resolved);
    for (const days of [3, 4, 5]) {
      await expect(page.getByText(`Застой ${days} дн.`)).toBeVisible();
    }
    return `${resolved}#shot`;
  },

  /**
   * Home with the notification center open on the arrhythmia of the MOB sprint; the path uses
   * `:orgSlug`.
   */
  'm4-home-arrhythmia': async (page, path) => {
    const { org } = await seedM4(page);
    // The first read of the sprint page saves the Pulse, and that creates the notification.
    await page.goto(`/o/${org.slug}/p/MOB/sprints/1`);
    await expect(
      page.getByRole('region', { name: 'Пульс спринта' }).getByText('Аритмия'),
    ).toBeVisible();

    const resolved = path.replace(':orgSlug', org.slug);
    await page.goto(resolved);
    await expect(page.getByText('Чек-ин пройден')).toBeVisible();
    await page
      .getByRole('banner')
      .getByRole('button', { name: /^Уведомления/ })
      .click();
    await expect(page.getByRole('dialog').getByText(/в зоне «Аритмия»/)).toBeVisible();
    // A modal center hides the main landmark that the capture spec waits for.
    await page.evaluate(() => {
      for (let node = document.querySelector('main'); node; node = node.parentElement) {
        node.removeAttribute('aria-hidden');
      }
    });
    return `${resolved}#shot`;
  },

  /** Page of the completed "Спринт 1" with its final Pulse; the path uses `:orgSlug`. */
  'm4-sprint-completed': async (page, path) => {
    const { org, takt } = await seedM4(page);
    await completeM4Sprint(page, takt.base, takt.sprintId);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByRole('main').getByText(/Пульс: \d+ из 100/),
    );
  },

  /** History with two completed sprints and their final Pulses; the path uses `:orgSlug`. */
  'm4-history': async (page, path) => {
    const { org, takt } = await seedM4(page);
    await completeM4Sprint(page, takt.base, takt.sprintId);
    const backlog = await page.request.get(`${BACKEND_URL}/api${takt.base}/backlog`);
    const { sections } = (await backlog.json()) as {
      sections: Array<{ sprint?: { id: string; name: string } }>;
    };
    // The first completion has created this sprint for the open issues.
    const secondId = sections.find((section) => section.sprint?.name === 'Спринт 3')!.sprint!.id;
    await sendAt(page.request, M4_NOW, 'POST', `${takt.base}/sprints/${secondId}/start`, {
      goal: 'Довести уведомления до релиза',
      startDate: '2027-01-18',
      endDate: '2027-01-31',
    });
    await sendAt(page.request, M4_NOW, 'POST', `${takt.base}/sprints/${secondId}/complete`, {
      openIssuesTo: 'backlog',
    });
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByRole('main').getByText(/Пульс: \d+ из 100/),
    );
  },

  /** Burndown of the active "Спринт 5" with scope changes; the path uses `:orgSlug`. */
  'm5-burndown': (page, path) =>
    openM5(page, path, () => page.getByRole('region', { name: 'Изменения скоупа' })),

  /** Velocity of four completed sprints; the path uses `:orgSlug`. */
  'm5-velocity': (page, path) =>
    openM5(page, path, () => page.getByRole('table', { name: 'Velocity по спринтам' })),

  /** Completed "Спринт 4" with the list of carried over issues open; the path uses `:orgSlug`. */
  'm5-sprint-report': async (page, path) => {
    const resolved = await openM5(page, path, () =>
      page.getByRole('region', { name: 'Отчёт по спринту' }),
    );
    const report = page.getByRole('region', { name: 'Отчёт по спринту' });
    await report.getByRole('button', { name: /^Перенесено/ }).click();
    await expect(report.getByRole('list', { name: /^Перенесено/ })).toBeVisible();
    return resolved;
  },

  /** The «Спринты» tab with four completed sprints; the path uses `:orgSlug`. */
  'm5-sprints': (page, path) =>
    openM5(page, path, () => page.getByRole('link', { name: 'Спринт 4' })),

  /**
   * Backlog with the planned "Спринт 6", whose header names the number of sprints in the
   * velocity; the path uses `:orgSlug`.
   */
  'm5-backlog-velocity': (page, path) =>
    openM5Planned(page, path, page.getByText(/Velocity за 3 спринта/)),

  /** Page of the planned "Спринт 6" with the velocity item in the checklist. */
  'm5-sprint-planned': (page, path) =>
    openM5Planned(page, path, page.getByText('Сумма SP в пределах velocity')),

  /** Retro of a completed sprint with the replay above it; the path uses `:orgSlug`. */
  'm5-retro': (page, path) =>
    openRetro(page, path, [
      page.getByRole('region', { name: 'Кардиограмма', exact: true }).getByRole('img'),
      page.getByText('Дробить задачи крупнее 5 SP'),
    ]),

  /** Retro of a sprint without check-ins, snapshots and cards; the path uses `:orgSlug`. */
  'm5-retro-quiet': (page, path) =>
    openRetro(
      page,
      path,
      [
        page.getByRole('region', { name: 'Кардиограмма', exact: true }),
        page.getByRole('region', { name: 'Что попробуем', exact: true }),
        page.getByText(/нет данных/i),
      ],
      { quiet: true },
    ),

  /** Page of a completed sprint with the «Ретро» block; the path uses `:orgSlug`. */
  'm5-sprint-retro': (page, path) =>
    openRetro(page, path, [page.getByRole('link', { name: 'Открыть ретро' })]),

  /** Page of the active "Спринт 5" with the small burndown; the path uses `:orgSlug`. */
  'm5-sprint-active': (page, path) =>
    openM5(page, path, () =>
      page.getByRole('region', { name: 'Burndown', exact: true }).getByRole('img'),
    ),

  /** Home of the demo organization with the cards of its active sprints. */
  'demo-home': async (page, path) => {
    await signInToDemo(page);
    return openLoaded(page, path, page.getByText('WEB: новогодняя акция'));
  },

  /** Board of the demo project MOB with the Pulse widget. */
  'demo-board': async (page, path) => {
    await signInToDemo(page);
    return openLoaded(page, path, page.getByText('Push-уведомления о статусе заказа'));
  },

  /** Active sprint of the demo project MOB with the Pulse and the team digest. */
  'demo-sprint': async (page, path) => {
    await signInToDemo(page);
    await page.goto(path);
    await expect(page.getByRole('region', { name: 'Дайджест команды' })).toBeVisible();
    // `/sprints/active` redirects, so the hash goes to the final address to avoid a reload.
    return `${new URL(page.url()).pathname}#shot`;
  },

  /** Hotkey cheat sheet over the demo board, opened with `?`. */
  'demo-cheat-sheet': async (page, path) => {
    await signInToDemo(page);
    const resolved = await openLoaded(
      page,
      path,
      page.getByText('Push-уведомления о статусе заказа'),
    );
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Горячие клавиши' })).toBeVisible();
    return resolved;
  },

  /** Command palette over the demo board with found issues. */
  'demo-palette': async (page, path) => {
    await signInToDemo(page);
    const resolved = await openLoaded(
      page,
      path,
      page.getByText('Push-уведомления о статусе заказа'),
    );
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Командная палитра' });
    await palette.getByRole('combobox').fill('оплат');
    await expect(palette.getByRole('option').filter({ hasText: /оплат/i }).first()).toBeVisible();
    return resolved;
  },

  /** Retro board of the last completed sprint of the demo project SHOP. */
  'demo-retro': async (page, path) => {
    await signInToDemo(page);
    return openLoaded(page, path, page.getByRole('heading', { name: 'Что попробуем' }));
  },

  /** Empty home of a new organization with the button «Загрузить пример». */
  'empty-home': async (page, path) => {
    const org = await ownOrganization(page);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByRole('button', { name: 'Загрузить пример' }),
    );
  },

  /** Backlog of the example project, loaded with the button on the empty home. */
  'example-backlog': async (page) => {
    const org = await ownOrganization(page);
    await page.goto(`/o/${org.slug}`);
    await page.getByRole('button', { name: 'Загрузить пример' }).click();
    await page.waitForURL(/\/backlog$/);
    const path = new URL(page.url()).pathname;
    return openLoaded(page, path, page.getByText('PRM-4', { exact: true }));
  },

  /** Members of an organization with one person, with the block «Пригласите команду». */
  'lone-members': async (page, path) => {
    const org = await ownOrganization(page);
    return openLoaded(
      page,
      path.replace(':orgSlug', org.slug),
      page.getByText('Пригласите команду'),
    );
  },
};
