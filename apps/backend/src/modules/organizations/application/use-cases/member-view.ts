import type { Membership } from '../../domain/membership.js';
import type { Organization } from '../../domain/organization.js';
import { MemberNotFoundError } from '../../domain/organizations.errors.js';
import type { DirectoryUser, UserDirectory } from '../ports/user-directory.js';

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

/** @returns the active memberships of the organization with their users */
export async function activeMemberViews(
  organization: Organization,
  directory: UserDirectory,
): Promise<MemberView[]> {
  const active = organization.memberships.filter((member) => member.isActive);
  const users = await directory.findByIds(active.map((member) => member.userId));
  const byId = new Map(users.map((user) => [user.id, user]));
  // A member whose user is gone from the directory (a deleted account) is not listed.
  return active.flatMap((membership) => {
    const user = byId.get(membership.userId);
    return user === undefined ? [] : [{ membership, user }];
  });
}
