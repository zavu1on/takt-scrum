import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryMembershipLookup } from '../../testing/in-memory-membership-lookup.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { FindActiveMembershipUseCase } from './find-active-membership.use-case.js';

describe('FindActiveMembershipUseCase', () => {
  let useCase: FindActiveMembershipUseCase;

  beforeEach(() => {
    const lookup = new InMemoryMembershipLookup();
    lookup.add(anOrganization({ id: 'o1', ownerId: 'user-anna' }));
    useCase = new FindActiveMembershipUseCase(lookup);
  });

  it('returns the membership id of an active member', async () => {
    expect(await useCase.execute({ organizationId: 'o1', userId: 'user-anna' })).toBe('o1-owner');
  });

  it('returns null for a user who is not a member', async () => {
    expect(await useCase.execute({ organizationId: 'o1', userId: 'stranger' })).toBeNull();
  });

  it('returns null for an unknown organization', async () => {
    expect(await useCase.execute({ organizationId: 'other', userId: 'user-anna' })).toBeNull();
  });
});
