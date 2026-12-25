import { OrganizationRepository } from '../application/ports/organization.repository.js';
import type { Organization } from '../domain/organization.js';
import { SlugTakenError } from '../domain/organizations.errors.js';

/** Fake of the repository port for unit tests. */
export class InMemoryOrganizationRepository extends OrganizationRepository {
  private readonly organizations = new Map<string, Organization>();

  findById(id: string): Promise<Organization | null> {
    return Promise.resolve(this.organizations.get(id) ?? null);
  }

  findByIdForUpdate(id: string): Promise<Organization | null> {
    return this.findById(id);
  }

  findBySlug(slug: string): Promise<Organization | null> {
    const found = [...this.organizations.values()].find((org) => org.slug.value === slug);
    return Promise.resolve(found ?? null);
  }

  findActiveByMember(userId: string): Promise<Organization[]> {
    return Promise.resolve(
      [...this.organizations.values()].filter(
        (org) => org.deletedAt === null && org.membershipOf(userId) !== undefined,
      ),
    );
  }

  findNotDeleted(ids: readonly string[]): Promise<Organization[]> {
    return Promise.resolve(
      [...this.organizations.values()].filter(
        (org) => ids.includes(org.id) && org.deletedAt === null,
      ),
    );
  }

  slugsStartingWith(prefix: string): Promise<string[]> {
    return Promise.resolve(
      [...this.organizations.values()]
        .map((org) => org.slug.value)
        .filter((slug) => slug.startsWith(prefix)),
    );
  }

  save(organization: Organization): Promise<void> {
    const clash = [...this.organizations.values()].some(
      (other) => other.id !== organization.id && other.slug.value === organization.slug.value,
    );
    if (clash)
      return Promise.reject(new SlugTakenError(`Slug is taken: ${organization.slug.value}`));
    this.organizations.set(organization.id, organization);
    return Promise.resolve();
  }
}
