import type { Membership } from '../../domain/membership.js';
import type { Organization } from '../../domain/organization.js';
import { MemberNotFoundError } from '../../domain/organizations.errors.js';
import type { DirectoryUser } from '../ports/user-directory.js';

/** An active membership together with the user who holds it. */
export interface MemberView {
  membership: Membership;
  user: DirectoryUser;
}

/**
 * @returns the active membership with the id
 * @throws MemberNotFoundError when there is none
 */
export function activeMemberById(organization: Organization, membershipId: string): Membership {
  const target = organization.membershipById(membershipId);
  if (target === undefined) throw new MemberNotFoundError('Member not found');
  return target;
}
