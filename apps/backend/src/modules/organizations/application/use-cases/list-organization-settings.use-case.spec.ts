import { describe, expect, it } from 'vitest';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { ListOrganizationSettingsUseCase } from './list-organization-settings.use-case.js';

describe('ListOrganizationSettingsUseCase', () => {
  it('returns the settings of the listed organizations that are not deleted', async () => {
    const organizations = new InMemoryOrganizationRepository();
    await organizations.save(anOrganization({ id: 'acme', slug: 'acme' }));
    await organizations.save(
      anOrganization({ id: 'gone', slug: 'gone', deletedAt: new Date('2027-01-01') }),
    );
    await organizations.save(anOrganization({ id: 'beta', slug: 'beta', timezone: 'Asia/Tokyo' }));
    await organizations.save(anOrganization({ id: 'other', slug: 'other' }));

    const listed = await new ListOrganizationSettingsUseCase(organizations).execute({
      organizationIds: ['acme', 'gone', 'beta'],
    });

    expect(
      listed.map(({ organizationId, settings }) => [organizationId, settings.timezone]),
    ).toEqual([
      ['acme', 'Europe/Moscow'],
      ['beta', 'Asia/Tokyo'],
    ]);
  });
});
