import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { extractLink, waitForInvitation, waitForMail } from '../support/mailpit';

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

/** Setups by name, referenced from the `setup` field of a route in the routes file. */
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
};
