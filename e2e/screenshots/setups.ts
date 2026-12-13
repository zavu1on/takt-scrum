import { randomUUID } from 'node:crypto';
import { expect, request, type APIRequestContext, type Page } from '@playwright/test';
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
};
