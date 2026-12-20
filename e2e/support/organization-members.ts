import { expect, type Account, type OrganizationSummary } from '../fixtures';

const BACKEND_URL = 'http://localhost:5000';
const APP_ORIGIN = 'http://localhost:3000';

/** Invites the member by email and accepts the invitation as them, all through the API. */
export async function joinOrganization(
  member: Account,
  organization: OrganizationSummary,
  invite: (emails: string[]) => Promise<void>,
) {
  await invite([member.user.email]);
  const list = await member.api.get(`${BACKEND_URL}/api/me/invitations`);
  const invitations = (await list.json()) as Array<{ id: string; organization: { slug: string } }>;
  const invitation = invitations.find((item) => item.organization.slug === organization.slug);
  expect(invitation, 'invitation is not listed').toBeDefined();
  const accepted = await member.api.post(
    `${BACKEND_URL}/api/me/invitations/${invitation!.id}/accept`,
    { headers: { Origin: APP_ORIGIN } },
  );
  expect(accepted.ok(), `accept failed: ${accepted.status()}`).toBe(true);
}

/** Finds the organization membership id of the account, which the project API needs. */
export async function membershipIdOf(
  owner: Account,
  organization: OrganizationSummary,
  member: Account,
) {
  const response = await owner.api.get(
    `${BACKEND_URL}/api/organizations/${organization.id}/members`,
  );
  const members = (await response.json()) as Array<{ membershipId: string; email: string }>;
  const found = members.find((item) => item.email === member.user.email);
  expect(found, 'member is not listed').toBeDefined();
  return found!.membershipId;
}
