import { describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { OrganizationNotFoundError } from '../../domain/organizations.errors.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { InMemoryUserDirectory } from '../../testing/in-memory-user-directory.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { ListActiveMembersUseCase } from './list-active-members.use-case.js';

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

const setUp = async (deletedAt: Date | null = null) => {
  const organizations = new InMemoryOrganizationRepository();
  const users = new InMemoryUserDirectory();
  users.add({ id: 'user-anna', name: 'Anna', email: 'anna@example.com' });
  users.add({ id: 'user-vera', name: 'Vera', email: 'vera@example.com' });
  await organizations.save(
    anOrganization({
      id: 'o1',
      deletedAt,
      memberships: [
        member('anna', OrganizationRoles.Owner),
        member('vera', OrganizationRoles.Member, MembershipStatuses.Removed),
      ],
    }),
  );
  return new ListActiveMembersUseCase(organizations, users);
};

describe('ListActiveMembersUseCase', () => {
  it('returns the active members without asking who reads them', async () => {
    const useCase = await setUp();

    const members = await useCase.execute({ organizationId: 'o1' });

    expect(members.map(({ membership, user }) => [membership.id, user.name])).toEqual([
      ['anna', 'Anna'],
    ]);
  });

  it('refuses a deleted organization', async () => {
    const useCase = await setUp(JOINED);

    await expect(useCase.execute({ organizationId: 'o1' })).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });
});
