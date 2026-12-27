import type { Organization } from '../../domain/organization.js';

/** Storage of `Organization` aggregates with their memberships. Deleted organizations are returned too. */
export abstract class OrganizationRepository {
  abstract findById(id: string): Promise<Organization | null>;

  /**
   * Like `findById`, but locks the organization until the end of the current `UnitOfWork`,
   * so concurrent changes run one after another.
   */
  abstract findByIdForUpdate(id: string): Promise<Organization | null>;

  abstract findBySlug(slug: string): Promise<Organization | null>;

  /** @returns the organizations that are not deleted and where the user has an active membership */
  abstract findActiveByMember(userId: string): Promise<Organization[]>;

  /** @returns those of the listed organizations that are not deleted, in no particular order */
  abstract findNotDeleted(ids: readonly string[]): Promise<Organization[]>;

  /** @returns all slugs that start with the prefix, including slugs of deleted organizations */
  abstract slugsStartingWith(prefix: string): Promise<string[]>;

  /**
   * Inserts or updates the organization and its memberships.
   * @throws SlugTakenError when another organization has the slug
   */
  abstract save(organization: Organization): Promise<void>;
}
