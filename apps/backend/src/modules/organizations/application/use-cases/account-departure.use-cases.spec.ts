import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { MemberDepartureHandlers } from '../member-departure-handlers.js';
import { DepartAllOrganizationsUseCase } from './depart-all-organizations.use-case.js';
import { FindBlockingOwnershipsUseCase } from './find-blocking-ownerships.use-case.js';

const NOW = new Date('2026-12-12T10:00:00Z');

const aMember = (id: string, role: OrganizationRoles) =>
  Membership.restore({
    id,
    userId: `user-${id}`,
    role,
    status: MembershipStatuses.Active,
    joinedAt: new Date('2026-12-02T09:00:00Z'),
    removedAt: null,
    lastVisitedAt: null,
  });

describe('account departure use cases', () => {
  let organizations: InMemoryOrganizationRepository;

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    await organizations.save(
      anOrganization({
        id: 'acme',
        name: 'Acme',
        slug: 'acme',
        memberships: [
          aMember('anna', OrganizationRoles.Owner),
          aMember('boris', OrganizationRoles.Member),
        ],
      }),
    );
    await organizations.save(
      anOrganization({
        id: 'solo',
        name: 'Solo',
        slug: 'solo',
        memberships: [aMember('anna', OrganizationRoles.Owner)],
      }),
    );
  });

  describe('FindBlockingOwnershipsUseCase', () => {
    it('lists the organizations where the user is the Owner among other members', async () => {
      const useCase = new FindBlockingOwnershipsUseCase(organizations);

      const blocking = await useCase.execute({ userId: 'user-anna' });

      expect(blocking).toEqual([{ name: 'Acme', slug: 'acme' }]);
    });

    it('lists nothing for a member', async () => {
      const useCase = new FindBlockingOwnershipsUseCase(organizations);

      expect(await useCase.execute({ userId: 'user-boris' })).toEqual([]);
    });
  });

  describe('DepartAllOrganizationsUseCase', () => {
    it('marks the solo organization deleted and removes the user from the others', async () => {
      await organizations.save(
        anOrganization({
          id: 'beta',
          name: 'Beta',
          slug: 'beta',
          memberships: [
            aMember('vera', OrganizationRoles.Owner),
            aMember('anna', OrganizationRoles.Member),
          ],
        }),
      );
      // Anna passed the ownership of Acme to Boris
      await organizations.save(
        anOrganization({
          id: 'acme',
          name: 'Acme',
          slug: 'acme',
          memberships: [
            aMember('boris', OrganizationRoles.Owner),
            aMember('anna', OrganizationRoles.Admin),
          ],
        }),
      );
      const useCase = new DepartAllOrganizationsUseCase(
        organizations,
        new ImmediateUnitOfWork(),
        new MemberDepartureHandlers(),
      );

      await useCase.execute({ userId: 'user-anna', now: NOW });

      expect((await organizations.findById('solo'))?.deletedAt).toEqual(NOW);
      expect((await organizations.findById('acme'))?.membershipOf('user-anna')).toBeUndefined();
      expect((await organizations.findById('beta'))?.membershipOf('user-anna')).toBeUndefined();
      expect((await organizations.findById('beta'))?.deletedAt).toBeNull();
    });
  });
});
