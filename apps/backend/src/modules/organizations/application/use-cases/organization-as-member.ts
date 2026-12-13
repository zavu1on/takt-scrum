import type { Membership } from '../../domain/membership.js';
import type { Organization } from '../../domain/organization.js';
import { OrganizationNotFoundError } from '../../domain/organizations.errors.js';

/** An organization and the active membership of the member who acts on it. */
export interface OrganizationAsMember {
  organization: Organization;
  membership: Membership;
}

/**
 * Pairs a loaded organization with the acting membership.
 * @throws OrganizationNotFoundError when the organization is missing or deleted, or the membership is not active
 */
export function asMember(
  organization: Organization | null,
  membershipId: string,
): OrganizationAsMember {
  const membership = organization?.membershipById(membershipId);
  if (organization === null || organization.deletedAt !== null || membership === undefined) {
    throw new OrganizationNotFoundError('Organization not found');
  }
  return { organization, membership };
}
