import type { MemberResponse, OrganizationRole } from '@takt/contracts';

/** Owners and admins manage other members. Nobody manages the Owner or themselves: that goes through the ownership transfer and leaving. */
export function canManageMember(
  viewer: { role: OrganizationRole; userId: string },
  member: Pick<MemberResponse, 'role' | 'userId'>,
): boolean {
  return (
    (viewer.role === 'owner' || viewer.role === 'admin') &&
    member.role !== 'owner' &&
    member.userId !== viewer.userId
  );
}
