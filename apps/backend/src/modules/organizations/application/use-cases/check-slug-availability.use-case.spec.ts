import { beforeEach, describe, expect, it } from 'vitest';
import { InvalidSlugError } from '../../domain/organizations.errors.js';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { anOrganization } from '../../testing/organization.factory.js';
import { CheckSlugAvailabilityUseCase } from './check-slug-availability.use-case.js';

describe('CheckSlugAvailabilityUseCase', () => {
  let organizations: InMemoryOrganizationRepository;
  let useCase: CheckSlugAvailabilityUseCase;

  beforeEach(() => {
    organizations = new InMemoryOrganizationRepository();
    useCase = new CheckSlugAvailabilityUseCase(organizations);
  });

  it('reports a free slug without a suggestion', async () => {
    const result = await useCase.execute({ userId: 'anna', slug: 'acme' });

    expect(result).toEqual({ slug: 'acme', available: true, suggestion: null });
  });

  it('reports a taken slug and suggests the first free suffix', async () => {
    await organizations.save(anOrganization({ id: 'o1', slug: 'acme' }));
    await organizations.save(anOrganization({ id: 'o2', slug: 'acme-2' }));

    const result = await useCase.execute({ userId: 'anna', slug: 'acme' });

    expect(result).toEqual({ slug: 'acme', available: false, suggestion: 'acme-3' });
  });

  it('counts the slug of a deleted organization as taken', async () => {
    await organizations.save(anOrganization({ slug: 'acme', deletedAt: new Date() }));

    expect((await useCase.execute({ userId: 'anna', slug: 'acme' })).available).toBe(false);
  });

  it('treats the own slug of the organization as free for a member', async () => {
    await organizations.save(anOrganization({ id: 'o1', slug: 'acme', ownerId: 'anna' }));

    const result = await useCase.execute({
      userId: 'anna',
      slug: 'acme',
      organizationId: 'o1',
    });

    expect(result.available).toBe(true);
  });

  it('does not treat the slug as own for a user outside the organization', async () => {
    await organizations.save(anOrganization({ id: 'o1', slug: 'acme', ownerId: 'boris' }));

    const result = await useCase.execute({ userId: 'anna', slug: 'acme', organizationId: 'o1' });

    expect(result.available).toBe(false);
  });

  it('rejects a slug with a broken format', async () => {
    await expect(useCase.execute({ userId: 'anna', slug: 'Ac' })).rejects.toThrow(InvalidSlugError);
  });
});
