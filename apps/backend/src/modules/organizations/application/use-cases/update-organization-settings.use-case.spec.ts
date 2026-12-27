import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { ForbiddenRoleError, SlugTakenError } from '../../domain/organizations.errors.js';
import { InvalidWorkingDaysError } from '../../../../shared/domain/calendar.errors.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { UpdateOrganizationSettingsUseCase } from './update-organization-settings.use-case.js';

const boris = Membership.restore({
  id: 'boris-membership',
  userId: 'boris',
  role: OrganizationRoles.Member,
  status: MembershipStatuses.Active,
  joinedAt: new Date('2026-12-01T00:00:00Z'),
  removedAt: null,
  lastVisitedAt: null,
});

describe('UpdateOrganizationSettingsUseCase', () => {
  let organizations: InMemoryOrganizationRepository;
  let useCase: UpdateOrganizationSettingsUseCase;

  beforeEach(async () => {
    organizations = new InMemoryOrganizationRepository();
    useCase = new UpdateOrganizationSettingsUseCase(organizations, new ImmediateUnitOfWork());
    await organizations.save(
      anOrganization({ id: 'o1', slug: 'acme', ownerId: 'anna', extraMemberships: [boris] }),
    );
  });

  it('changes the name, the time zone and the working days together', async () => {
    const { organization } = await useCase.execute({
      organizationId: 'o1',
      membershipId: 'o1-owner',
      name: 'Acme Inc',
      timezone: 'Asia/Tokyo',
      workingDays: [1, 2, 3, 4],
    });

    const stored = (await organizations.findById('o1'))!;
    expect(stored).toBe(organization);
    expect(stored.name.value).toBe('Acme Inc');
    expect(stored.settings.timezone).toBe('Asia/Tokyo');
    expect(stored.settings.workingDays.days).toEqual([1, 2, 3, 4]);
  });

  it('frees the old slug after the change', async () => {
    await useCase.execute({ organizationId: 'o1', membershipId: 'o1-owner', slug: 'acme-inc' });

    expect(await organizations.findBySlug('acme')).toBeNull();
    expect((await organizations.findBySlug('acme-inc'))?.id).toBe('o1');
  });

  it('refuses a slug of another organization', async () => {
    await organizations.save(anOrganization({ id: 'o2', slug: 'beta', ownerId: 'anna' }));

    await expect(
      useCase.execute({ organizationId: 'o1', membershipId: 'o1-owner', slug: 'beta' }),
    ).rejects.toThrow(SlugTakenError);
  });

  it('refuses a Member', async () => {
    await expect(
      useCase.execute({ organizationId: 'o1', membershipId: 'boris-membership', name: 'Hacked' }),
    ).rejects.toThrow(ForbiddenRoleError);
  });

  it('rejects empty working days', async () => {
    await expect(
      useCase.execute({
        organizationId: 'o1',
        membershipId: 'o1-owner',
        name: 'Other name',
        workingDays: [],
      }),
    ).rejects.toThrow(InvalidWorkingDaysError);
  });
});
