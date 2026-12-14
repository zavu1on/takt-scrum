import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { MemberDeparture, MemberDepartureHandlers } from '../member-departure-handlers.js';
import { DepartAllOrganizationsUseCase } from './depart-all-organizations.use-case.js';

const NOW = new Date('2026-12-12T10:00:00Z');
const member = (id: string, userId: string, role: OrganizationRoles) =>
  Membership.restore({
    id,
    userId,
    role,
    status: MembershipStatuses.Active,
    joinedAt: NOW,
    removedAt: null,
    lastVisitedAt: null,
  });

describe('DepartAllOrganizationsUseCase notifications', () => {
  let handlers: MemberDepartureHandlers;
  let departures: MemberDeparture[];
  let useCase: DepartAllOrganizationsUseCase;

  beforeEach(async () => {
    const organizations = new InMemoryOrganizationRepository();
    handlers = new MemberDepartureHandlers();
    departures = [];
    handlers.register(async (departure) => {
      departures.push(departure);
    });
    useCase = new DepartAllOrganizationsUseCase(organizations, new ImmediateUnitOfWork(), handlers);
    await organizations.save(
      anOrganization({
        id: 'acme',
        slug: 'acme',
        memberships: [
          member('boris', 'user-boris', OrganizationRoles.Owner),
          member('vera-acme', 'user-vera', OrganizationRoles.Member),
        ],
      }),
    );
    await organizations.save(
      anOrganization({
        id: 'solo',
        slug: 'solo',
        memberships: [member('vera-solo', 'user-vera', OrganizationRoles.Owner)],
      }),
    );
  });

  it('notifies about the removed membership and not about the organization marked deleted', async () => {
    await useCase.execute({ userId: 'user-vera', now: NOW });

    expect(departures).toEqual([
      {
        organizationId: 'acme',
        membershipIds: ['vera-acme'],
        userIds: ['user-vera'],
        actorUserId: 'user-vera',
      },
    ]);
  });

  it('fails when a handler fails', async () => {
    handlers.register(async () => {
      throw new Error('handler failed');
    });

    await expect(useCase.execute({ userId: 'user-vera', now: NOW })).rejects.toThrow(
      'handler failed',
    );
  });
});
