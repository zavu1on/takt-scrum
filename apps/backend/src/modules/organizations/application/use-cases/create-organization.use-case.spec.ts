import { beforeEach, describe, expect, it } from 'vitest';
import { InMemoryOrganizationRepository } from '../../testing/in-memory-organization.repository.js';
import { InMemoryUserDirectory } from '../../testing/in-memory-user-directory.js';
import { FixedClock } from '../../testing/fixed-clock.js';
import { ImmediateUnitOfWork } from '../../testing/immediate-unit-of-work.js';
import { anOrganization } from '../../testing/organization.factory.js';
import {
  InvalidOrganizationNameError,
  InvalidSlugError,
  SlugTakenError,
} from '../../domain/organizations.errors.js';
import { CreateOrganizationUseCase } from './create-organization.use-case.js';

describe('CreateOrganizationUseCase', () => {
  let organizations: InMemoryOrganizationRepository;
  let users: InMemoryUserDirectory;
  let useCase: CreateOrganizationUseCase;
  const now = new Date('2026-12-12T10:00:00Z');

  beforeEach(() => {
    organizations = new InMemoryOrganizationRepository();
    users = new InMemoryUserDirectory();
    users.add({ id: 'anna', timezone: 'Europe/Moscow' });
    useCase = new CreateOrganizationUseCase(
      organizations,
      users,
      new ImmediateUnitOfWork(),
      new FixedClock(now),
    );
  });

  it('creates an organization where the creator is the Owner and takes her time zone', async () => {
    const organization = await useCase.execute({ userId: 'anna', name: 'Acme', slug: 'acme' });

    const stored = await organizations.findById(organization.id);
    expect(stored?.slug.value).toBe('acme');
    expect(stored?.settings.timezone).toBe('Europe/Moscow');
    expect(stored?.membershipOf('anna')).toMatchObject({ role: 'owner', joinedAt: now });
  });

  it('trims the name', async () => {
    const organization = await useCase.execute({ userId: 'anna', name: '  Acme  ', slug: 'acme' });

    expect(organization.name.value).toBe('Acme');
  });

  it('rejects a name of one character and stores nothing', async () => {
    await expect(useCase.execute({ userId: 'anna', name: 'A', slug: 'acme' })).rejects.toThrow(
      InvalidOrganizationNameError,
    );
    expect(await organizations.findBySlug('acme')).toBeNull();
  });

  it('rejects a slug with a broken format', async () => {
    await expect(useCase.execute({ userId: 'anna', name: 'Acme', slug: 'Acme' })).rejects.toThrow(
      InvalidSlugError,
    );
  });

  it('rejects a slug that another organization uses', async () => {
    await organizations.save(anOrganization({ slug: 'acme' }));

    await expect(useCase.execute({ userId: 'anna', name: 'Acme', slug: 'acme' })).rejects.toThrow(
      SlugTakenError,
    );
  });
});
