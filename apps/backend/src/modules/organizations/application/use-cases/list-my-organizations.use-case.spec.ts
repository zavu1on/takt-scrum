import { beforeEach, describe, expect, it } from 'vitest';
import { Membership } from '../../domain/membership.js';
import { MembershipStatuses, OrganizationRoles } from '../../domain/organization-roles.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { ListMyOrganizationsUseCase } from './list-my-organizations.use-case.js';

const membership = (
  userId: string,
  role: OrganizationRoles,
  extra: { lastVisitedAt?: Date | null; status?: MembershipStatuses } = {},
) =>
  Membership.restore({
    id: `m-${userId}-${role}-${Math.random()}`,
    userId,
    role,
    status: extra.status ?? MembershipStatuses.Active,
    joinedAt: new Date('2026-12-01T00:00:00Z'),
    removedAt: null,
    lastVisitedAt: extra.lastVisitedAt ?? null,
  });

describe('ListMyOrganizationsUseCase', () => {
  let organizations: InMemoryOrganizationRepository;
  let useCase: ListMyOrganizationsUseCase;

  beforeEach(() => {
    organizations = new InMemoryOrganizationRepository();
    useCase = new ListMyOrganizationsUseCase(organizations);
  });

  it('is empty for a user without organizations', async () => {
    expect(await useCase.execute({ userId: 'anna' })).toEqual([]);
  });

  it('shows the role of the user in each organization', async () => {
    await organizations.save(
      anOrganization({ id: 'o1', name: 'Acme', slug: 'acme', ownerId: 'anna' }),
    );
    await organizations.save(
      anOrganization({
        id: 'o2',
        name: 'Beta',
        slug: 'beta',
        ownerId: 'boris',
        extraMemberships: [membership('anna', OrganizationRoles.Member)],
      }),
    );

    const list = await useCase.execute({ userId: 'anna' });

    expect(list.map((item) => [item.organization.name.value, item.membership.role])).toEqual([
      ['Acme', 'owner'],
      ['Beta', 'member'],
    ]);
  });

  it('orders by the last visit, then puts never visited organizations last by name', async () => {
    const yesterday = new Date('2026-12-11T10:00:00Z');
    const today = new Date('2026-12-12T10:00:00Z');
    const visited = (lastVisitedAt: Date | null) => [
      membership('anna', OrganizationRoles.Member, { lastVisitedAt }),
    ];
    const boss = { ownerId: 'boris' };
    await organizations.save(
      anOrganization({
        id: 'o1',
        name: 'Acme',
        slug: 'acme',
        ...boss,
        extraMemberships: visited(yesterday),
      }),
    );
    await organizations.save(
      anOrganization({
        id: 'o2',
        name: 'Beta',
        slug: 'beta',
        ...boss,
        extraMemberships: visited(today),
      }),
    );
    await organizations.save(
      anOrganization({
        id: 'o3',
        name: 'Gamma',
        slug: 'gamma',
        ...boss,
        extraMemberships: visited(null),
      }),
    );
    await organizations.save(
      anOrganization({
        id: 'o4',
        name: 'Alpha',
        slug: 'alpha',
        ...boss,
        extraMemberships: visited(null),
      }),
    );

    const list = await useCase.execute({ userId: 'anna' });

    expect(list.map((item) => item.organization.name.value)).toEqual([
      'Beta',
      'Acme',
      'Alpha',
      'Gamma',
    ]);
  });

  it('skips organizations where the membership was removed', async () => {
    await organizations.save(
      anOrganization({
        slug: 'acme',
        ownerId: 'boris',
        extraMemberships: [
          membership('anna', OrganizationRoles.Member, { status: MembershipStatuses.Removed }),
        ],
      }),
    );

    expect(await useCase.execute({ userId: 'anna' })).toEqual([]);
  });

  it('skips deleted organizations', async () => {
    await organizations.save(anOrganization({ ownerId: 'anna', deletedAt: new Date() }));

    expect(await useCase.execute({ userId: 'anna' })).toEqual([]);
  });
});
