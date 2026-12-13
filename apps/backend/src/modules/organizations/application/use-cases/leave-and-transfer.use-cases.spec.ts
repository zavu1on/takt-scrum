import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import {
  InvalidTransferTargetError,
  OrganizationNotFoundError,
  OwnerCannotLeaveError,
} from '../../domain/organizations.errors.js';
import { MemberDepartureHandlers } from '../member-departure-handlers.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { LeaveOrganizationUseCase } from './leave-organization.use-case.js';
import { TransferOwnershipUseCase } from './transfer-ownership.use-case.js';

const NOW = new Date('2026-12-12T10:00:00Z');
const member = (id: string, role: OrganizationRoles, status = MembershipStatuses.Active) =>
  Membership.restore({
    id,
    userId: `user-${id}`,
    role,
    status,
    joinedAt: NOW,
    removedAt: status === MembershipStatuses.Removed ? NOW : null,
    lastVisitedAt: null,
  });

describe('leaving and ownership transfer', () => {
  let organizations: InMemoryOrganizationRepository;
  let leave: LeaveOrganizationUseCase;
  let transfer: TransferOwnershipUseCase;

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    const unitOfWork = new ImmediateUnitOfWork();
    leave = new LeaveOrganizationUseCase(
      organizations,
      unitOfWork,
      new FixedClock(NOW),
      new MemberDepartureHandlers(),
    );
    transfer = new TransferOwnershipUseCase(organizations, unitOfWork);
    await organizations.save(
      anOrganization({
        id: 'o1',
        memberships: [
          member('anna', OrganizationRoles.Owner),
          member('boris', OrganizationRoles.Member),
          member('gleb', OrganizationRoles.Member, MembershipStatuses.Removed),
        ],
      }),
    );
  });

  const roleOf = async (id: string) =>
    (await organizations.findById('o1'))!.memberships.find((m) => m.id === id)!.role;

  it('removes the membership of a member who leaves', async () => {
    await leave.execute({ organizationId: 'o1', membershipId: 'boris' });

    expect((await organizations.findById('o1'))!.membershipOf('user-boris')).toBeUndefined();
  });

  it('keeps the Owner who tries to leave', async () => {
    await expect(leave.execute({ organizationId: 'o1', membershipId: 'anna' })).rejects.toThrow(
      OwnerCannotLeaveError,
    );
    expect(await roleOf('anna')).toBe(OrganizationRoles.Owner);
  });

  it('does not let a removed member leave again', async () => {
    await expect(leave.execute({ organizationId: 'o1', membershipId: 'gleb' })).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });

  it('swaps the roles on an ownership transfer', async () => {
    await transfer.execute({
      organizationId: 'o1',
      membershipId: 'anna',
      targetMembershipId: 'boris',
    });

    expect(await roleOf('boris')).toBe(OrganizationRoles.Owner);
    expect(await roleOf('anna')).toBe(OrganizationRoles.Admin);
  });

  it.each(['gleb', 'unknown'])('rejects the transfer target %s', async (targetMembershipId) => {
    await expect(
      transfer.execute({ organizationId: 'o1', membershipId: 'anna', targetMembershipId }),
    ).rejects.toThrow(InvalidTransferTargetError);
    expect(await roleOf('anna')).toBe(OrganizationRoles.Owner);
  });
});
