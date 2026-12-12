import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { OrganizationNotFoundError } from '../../domain/organizations.errors.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { ListMyOrganizationsUseCase } from './list-my-organizations.use-case.js';
import { RecordVisitUseCase } from './record-visit.use-case.js';

const NOW = new Date('2026-12-12T10:00:00Z');

describe('RecordVisitUseCase', () => {
  let organizations: InMemoryOrganizationRepository;
  let clock: FixedClock;
  let useCase: RecordVisitUseCase;

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    clock = new FixedClock(NOW);
    useCase = new RecordVisitUseCase(organizations, new ImmediateUnitOfWork(), clock);
    await organizations.save(
      anOrganization({ id: 'o1', name: 'Acme', slug: 'acme', ownerId: 'anna' }),
    );
    await organizations.save(
      anOrganization({ id: 'o2', name: 'Beta', slug: 'beta', ownerId: 'anna' }),
    );
  });

  it('puts the visited organization first in the list of the member', async () => {
    const list = new ListMyOrganizationsUseCase(organizations);
    await useCase.execute({ organizationId: 'o1', membershipId: 'o1-owner' });
    clock = new FixedClock(new Date('2026-12-13T10:00:00Z'));
    useCase = new RecordVisitUseCase(organizations, new ImmediateUnitOfWork(), clock);

    await useCase.execute({ organizationId: 'o2', membershipId: 'o2-owner' });

    const names = (await list.execute({ userId: 'anna' })).map(
      (item) => item.organization.name.value,
    );
    expect(names).toEqual(['Beta', 'Acme']);
  });

  it('rejects a membership that is not active', async () => {
    const removed = Membership.restore({
      id: 'gone',
      userId: 'boris',
      role: OrganizationRoles.Member,
      status: MembershipStatuses.Removed,
      joinedAt: NOW,
      removedAt: NOW,
      lastVisitedAt: null,
    });
    await organizations.save(
      anOrganization({ id: 'o3', slug: 'gamma', extraMemberships: [removed] }),
    );

    await expect(useCase.execute({ organizationId: 'o3', membershipId: 'gone' })).rejects.toThrow(
      OrganizationNotFoundError,
    );
  });
});
