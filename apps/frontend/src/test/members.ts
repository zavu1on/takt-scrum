import type { ChangeMemberRoleRequest, MemberResponse } from '@takt/contracts';
import { http, HttpResponse } from 'msw';
import { incomingInvitationsAre } from './invitations';
import { makeOrganizationItem, organizationsAre, visitsAccepted } from './organizations';
import { server } from './server';
import { makeUser, meAs } from './users';

let counter = 0;

export function makeMember(overrides: Partial<MemberResponse> = {}): MemberResponse {
  counter += 1;
  const suffix = String(counter).padStart(12, '0');
  return {
    membershipId: `7a1c2a52-6a0e-4a3b-9d61-${suffix}`,
    userId: `8b1c2a52-6a0e-4a3b-9d61-${suffix}`,
    name: 'Участник',
    email: `member${counter}@example.com`,
    avatarUrl: null,
    role: 'member',
    joinedAt: '2030-01-15T10:00:00.000Z',
    ...overrides,
  };
}

/**
 * The handlers of the members of the organization `acme`, seen by `viewer`. PATCH and DELETE are applied to
 * the list and recorded. `GET /api/organizations/:orgId/members` always answers with the current list.
 */
export function membersServer(viewer: MemberResponse, others: MemberResponse[]) {
  const item = makeOrganizationItem({ name: 'Acme', slug: 'acme', role: viewer.role });
  let members = [viewer, ...others];
  const roleChanges: { membershipId: string; role: ChangeMemberRoleRequest['role'] }[] = [];
  const removed: string[] = [];
  server.use(
    meAs(makeUser({ id: viewer.userId, name: viewer.name, email: viewer.email })),
    visitsAccepted(),
    incomingInvitationsAre([]),
    organizationsAre([item]),
    http.get('*/api/organizations/:orgId/members', () => HttpResponse.json(members)),
    http.patch('*/api/organizations/:orgId/members/:membershipId', async ({ params, request }) => {
      const body = (await request.json()) as ChangeMemberRoleRequest;
      const membershipId = String(params.membershipId);
      roleChanges.push({ membershipId, role: body.role });
      members = members.map((member) =>
        member.membershipId === membershipId ? { ...member, role: body.role } : member,
      );
      return HttpResponse.json(members.find((member) => member.membershipId === membershipId));
    }),
    http.delete('*/api/organizations/:orgId/members/:membershipId', ({ params }) => {
      const membershipId = String(params.membershipId);
      removed.push(membershipId);
      members = members.filter((member) => member.membershipId !== membershipId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return { item, roleChanges, removed };
}
