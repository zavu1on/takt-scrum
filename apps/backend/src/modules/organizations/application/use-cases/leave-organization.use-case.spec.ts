import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { OwnerCannotLeaveError } from '../../domain/organizations.errors.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { MemberDeparture, MemberDepartureHandlers } from '../member-departure-handlers.js';
import { LeaveOrganizationUseCase } from './leave-organization.use-case.js';

const NOW = new Date('2026-12-12T10:00:00Z');
const member = (id: string, role: OrganizationRoles) =>
  Membership.restore({
    id,
    userId: `user-${id}`,
    role,
    status: MembershipStatuses.Active,
    joinedAt: NOW,
    removedAt: null,
    lastVisitedAt: null,
  });

describe('LeaveOrganizationUseCase', () => {
  let handlers: MemberDepartureHandlers;
  let departures: MemberDeparture[];
  let useCase: LeaveOrganizationUseCase;

  beforeEach(async () => {
    const organizations = new InMemoryOrganizationRepository();
    handlers = new MemberDepartureHandlers();
    departures = [];
    handlers.register(async (departure) => {
      departures.push(departure);
    });
    useCase = new LeaveOrganizationUseCase(
      organizations,
      new ImmediateUnitOfWork(),
      new FixedClock(NOW),
      handlers,
    );
    await organizations.save(
      anOrganization({
        id: 'o1',
        memberships: [
          member('anna', OrganizationRoles.Owner),
          member('vera', OrganizationRoles.Member),
        ],
      }),
    );
  });

  it('notifies the handlers about the membership that left', async () => {
    await useCase.execute({ organizationId: 'o1', membershipId: 'vera' });

    expect(departures).toEqual([
      {
        organizationId: 'o1',
        membershipIds: ['vera'],
        userIds: ['user-vera'],
        actorUserId: 'user-vera',
      },
    ]);
  });

  it('does not notify when the Owner tries to leave', async () => {
    await expect(useCase.execute({ organizationId: 'o1', membershipId: 'anna' })).rejects.toThrow(
      OwnerCannotLeaveError,
    );
    expect(departures).toEqual([]);
  });

  it('fails when a handler fails', async () => {
    handlers.register(async () => {
      throw new Error('handler failed');
    });

    await expect(useCase.execute({ organizationId: 'o1', membershipId: 'vera' })).rejects.toThrow(
      'handler failed',
    );
  });
});
