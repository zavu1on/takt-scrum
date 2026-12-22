import { randomUUID } from 'node:crypto';
import {
  test as base,
  expect,
  type APIRequestContext,
  type Browser,
  type BrowserContext,
  type BrowserContextOptions,
  type Page,
} from '@playwright/test';
import { extractLink, waitForMail } from '../support/mailpit';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

export const TEST_PASSWORD = 'correct-horse-battery';

export interface TestUser {
  name: string;
  email: string;
  password: string;
}

/** A user registered through the API, with an API context that holds their session cookie. */
export interface Account {
  user: TestUser;
  api: APIRequestContext;
  /** Opens a browser page that is already signed in as this user. */
  openPage: () => Promise<Page>;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
}

export interface ProjectSummary {
  id: string;
  key: string;
  name: string;
}

export interface IssueSummary {
  id: string;
  key: string;
  type: 'epic' | 'story' | 'task' | 'bug';
  title: string;
  storyPoints: number | null;
}

/** The fields of `PATCH .../issues/:issueRef` that the tests change. */
export interface IssueChanges {
  title?: string;
  status?: 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';
  priority?: 'urgent' | 'high' | 'medium' | 'low';
  storyPoints?: number | null;
  assigneeId?: string | null;
  epicId?: string | null;
  labelIds?: string[];
  acceptanceCriteria?: Array<{ text: string; done: boolean }>;
  /** A ProseMirror document of the rich text editor. */
  description?: Record<string, unknown> | null;
}

interface Options {
  /**
   * The current time of the test as an ISO 8601 UTC instant. The backend and the browser both
   * see it, and it does not move. Without it they use the real time.
   */
  now: string | undefined;
}

interface Fixtures {
  /** Registers a user through the API and keeps their session. Contexts are closed after the test. */
  createAccount: (name?: string) => Promise<Account>;
  /** Confirms the email of the account by following the link from the mail. */
  verifyEmail: (account: Account) => Promise<void>;
  /** Creates an organization as the account. The slug gets a random suffix, because slugs are unique. */
  createOrganization: (account: Account, name: string) => Promise<OrganizationSummary>;
  /** Invites emails to the organization as the account (the email of the account must be verified). */
  inviteMembers: (
    account: Account,
    organization: OrganizationSummary,
    emails: string[],
    role?: 'admin' | 'member',
  ) => Promise<void>;
  /** Creates a project in the organization as the account. */
  createProject: (
    account: Account,
    organization: OrganizationSummary,
    project: { name: string; key: string },
  ) => Promise<ProjectSummary>;
  /** Adds an organization member to the project as the account (it needs the permission to manage members). */
  addProjectMember: (
    account: Account,
    organization: OrganizationSummary,
    project: ProjectSummary,
    member: {
      membershipId: string;
      role: 'lead' | 'member' | 'viewer';
      scrumRole?: 'product_owner' | 'scrum_master' | 'developer';
    },
  ) => Promise<void>;
  /** Creates an issue in the project backlog as the account. */
  createIssue: (
    account: Account,
    organization: OrganizationSummary,
    project: ProjectSummary,
    issue: { type: 'epic' | 'story' | 'task' | 'bug'; title: string; storyPoints?: number },
  ) => Promise<IssueSummary>;
  /** Changes fields of an issue (by key or id) as the account. Only the sent fields change. */
  updateIssue: (
    account: Account,
    organization: OrganizationSummary,
    project: ProjectSummary,
    issueRef: string,
    changes: IssueChanges,
  ) => Promise<void>;
  /** Registers a new user through the API with a unique email. */
  createUser: (name?: string) => Promise<TestUser>;
  /** A page of a context that is already signed in as a fresh user. */
  signedInPage: { page: Page; user: TestUser };
}

async function signUp(request: APIRequestContext, user: TestUser) {
  const response = await request.post(`${BACKEND_URL}/api/auth/sign-up/email`, {
    headers: { Origin: APP_ORIGIN },
    data: { ...user, timezone: 'Europe/Moscow' },
  });
  expect(response.ok(), `sign-up failed: ${response.status()}`).toBe(true);
}

async function freezeBrowserTime(context: BrowserContext, now: string | undefined) {
  if (now) await context.clock.setFixedTime(new Date(now));
}

async function newSignedInContext(
  browser: Browser,
  storageState: BrowserContextOptions['storageState'],
  now: string | undefined,
) {
  const context = await browser.newContext({
    baseURL: APP_ORIGIN,
    storageState,
    locale: 'ru-RU',
  });
  await freezeBrowserTime(context, now);
  return context;
}

export const test = base.extend<Options & Fixtures>({
  now: [undefined, { option: true }],
  // Playwright applies these headers to every browser and API context of the test.
  extraHTTPHeaders: async ({ extraHTTPHeaders, now }, use) => {
    await use(now ? { ...extraHTTPHeaders, 'X-Takt-Now': now } : extraHTTPHeaders);
  },
  context: async ({ context, now }, use) => {
    await freezeBrowserTime(context, now);
    await use(context);
  },
  createAccount: async ({ browser, playwright, now }, use) => {
    const contexts: Array<APIRequestContext | BrowserContext> = [];
    await use(async (name = 'Анна') => {
      const user: TestUser = {
        name,
        email: `user-${randomUUID()}@example.com`,
        password: TEST_PASSWORD,
      };
      const api = await playwright.request.newContext();
      contexts.push(api);
      await signUp(api, user);
      return {
        user,
        api,
        openPage: async () => {
          const context = await newSignedInContext(browser, await api.storageState(), now);
          contexts.push(context);
          return context.newPage();
        },
      };
    });
    await Promise.all(
      contexts.map((context) => ('dispose' in context ? context.dispose() : context.close())),
    );
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  verifyEmail: async ({}, use) => {
    await use(async ({ user, api }) => {
      const mail = await waitForMail(user.email, 'Подтвердите email в Takt');
      const response = await api.get(extractLink(mail));
      expect(response.ok(), `verification failed: ${response.status()}`).toBe(true);
    });
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  createOrganization: async ({}, use) => {
    await use(async ({ api }, name) => {
      const slug = `org-${randomUUID().slice(0, 8)}`;
      const response = await api.post(`${BACKEND_URL}/api/organizations`, {
        headers: { Origin: APP_ORIGIN },
        data: { name, slug },
      });
      expect(response.status(), 'organization was not created').toBe(201);
      const body = (await response.json()) as OrganizationSummary;
      return { id: body.id, name: body.name, slug: body.slug };
    });
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  inviteMembers: async ({}, use) => {
    await use(async ({ api }, organization, emails, role = 'member') => {
      const response = await api.post(
        `${BACKEND_URL}/api/organizations/${organization.id}/invitations`,
        { headers: { Origin: APP_ORIGIN }, data: { emails, role } },
      );
      expect(response.status(), 'invitations were not created').toBe(201);
    });
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  createProject: async ({}, use) => {
    await use(async ({ api }, organization, { name, key }) => {
      const response = await api.post(
        `${BACKEND_URL}/api/organizations/${organization.id}/projects`,
        {
          headers: { Origin: APP_ORIGIN },
          data: { name, key },
        },
      );
      expect(response.status(), 'project was not created').toBe(201);
      const body = (await response.json()) as ProjectSummary;
      return { id: body.id, key: body.key, name: body.name };
    });
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  addProjectMember: async ({}, use) => {
    await use(async ({ api }, organization, project, member) => {
      const response = await api.post(
        `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/members`,
        { headers: { Origin: APP_ORIGIN }, data: member },
      );
      expect(response.status(), 'project member was not added').toBe(201);
    });
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  createIssue: async ({}, use) => {
    await use(async ({ api }, organization, project, issue) => {
      const response = await api.post(
        `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/issues`,
        { headers: { Origin: APP_ORIGIN }, data: issue },
      );
      expect(response.status(), 'issue was not created').toBe(201);
      return (await response.json()) as IssueSummary;
    });
  },
  // Playwright requires an object pattern as the first argument, even when no fixture is used.
  // oxlint-disable-next-line no-empty-pattern
  updateIssue: async ({}, use) => {
    await use(async ({ api }, organization, project, issueRef, changes) => {
      const response = await api.patch(
        `${BACKEND_URL}/api/organizations/${organization.id}/projects/${project.key}/issues/${issueRef}`,
        { headers: { Origin: APP_ORIGIN }, data: changes },
      );
      expect(response.status(), 'issue was not updated').toBe(200);
    });
  },
  createUser: async ({ request }, use) => {
    await use(async (name = 'Анна') => {
      const user = {
        name,
        email: `user-${randomUUID()}@example.com`,
        password: TEST_PASSWORD,
      };
      await signUp(request, user);
      return user;
    });
  },
  signedInPage: async ({ browser, playwright, now }, use) => {
    const user: TestUser = {
      name: 'Анна',
      email: `user-${randomUUID()}@example.com`,
      password: TEST_PASSWORD,
    };
    // A separate API context keeps the cookie, which is then saved as storageState.
    const api = await playwright.request.newContext();
    await signUp(api, user);
    const storageState = await api.storageState();
    await api.dispose();

    const context = await newSignedInContext(browser, storageState, now);
    const page = await context.newPage();
    await use({ page, user });
    await context.close();
  },
});

export { expect };
