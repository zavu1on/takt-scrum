import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { InMemoryUserDirectory } from '../../testing/in-memory-user-directory.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { ListMembersUseCase } from './list-members.use-case.js';

const JOINED = new Date('2026-12-02T09:00:00Z');
const member = (id: string, role: OrganizationRoles, status = MembershipStatuses.Active) =>
  Membership.restore({
    id,
    userId: `user-${id}`,
    role,
    status,
    joinedAt: JOINED,
    removedAt: status === MembershipStatuses.Removed ? JOINED : null,
    lastVisitedAt: null,
  });

describe('ListMembersUseCase', () => {
  let useCase: ListMembersUseCase;

  beforeEach(async () => {
    const organizations = new InMemoryOrganizationRepository();
    const users = new InMemoryUserDirectory();
    users.add({ id: 'user-anna', name: 'Anna', email: 'anna@example.com', avatarUrl: '/a.webp' });
    users.add({ id: 'user-boris', name: 'Boris', email: 'boris@example.com' });
    users.add({ id: 'user-vera', name: 'Vera', email: 'vera@example.com' });
    await organizations.save(
      anOrganization({
        id: 'o1',
        memberships: [
          member('anna', OrganizationRoles.Owner),
          member('boris', OrganizationRoles.Admin),
          member('vera', OrganizationRoles.Member, MembershipStatuses.Removed),
        ],
      }),
    );
    useCase = new ListMembersUseCase(organizations, users);
  });

  it('returns the membership and the user data of every active member', async () => {
    const members = await useCase.execute({ organizationId: 'o1', membershipId: 'boris' });

    expect(
      members.map(({ membership, user }) => ({
        id: membership.id,
        userId: membership.userId,
        role: membership.role,
        joinedAt: membership.joinedAt,
        name: user.name,
        email: user.email,
        avatarUrl: user.avatarUrl,
      })),
    ).toEqual([
      {
        id: 'anna',
        userId: 'user-anna',
        role: 'owner',
        joinedAt: JOINED,
        name: 'Anna',
        email: 'anna@example.com',
        avatarUrl: '/a.webp',
      },
      {
        id: 'boris',
        userId: 'user-boris',
        role: 'admin',
        joinedAt: JOINED,
        name: 'Boris',
        email: 'boris@example.com',
        avatarUrl: null,
      },
    ]);
  });

  it('leaves out removed members', async () => {
    const members = await useCase.execute({ organizationId: 'o1', membershipId: 'anna' });

    expect(members.map(({ membership }) => membership.id)).not.toContain('vera');
  });
});
