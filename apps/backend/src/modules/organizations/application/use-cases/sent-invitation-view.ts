import type { Invitation } from '../../domain/invitation.js';
import type { InvitationStatuses } from '../../domain/invitation-statuses.js';
import type { UserDirectory } from '../ports/user-directory.js';

/** A sent invitation as an Owner or an Admin sees it. */
export interface SentInvitationView {
  invitation: Invitation;
  /** The status at the time of the request, so a pending invitation past its term is `expired`. */
  status: InvitationStatuses;
  /** Empty when the account of the inviter is deleted. */
  invitedByName: string;
}

/** Adds the status at `now` and the name of the inviter to the invitations. */
export async function toSentInvitationViews(
  invitations: readonly Invitation[],
  users: UserDirectory,
  now: Date,
): Promise<SentInvitationView[]> {
  const inviters = await users.findByIds([...new Set(invitations.map((item) => item.invitedBy))]);
  const names = new Map(inviters.map((user) => [user.id, user.name]));
  return invitations.map((invitation) => ({
    invitation,
    status: invitation.statusAt(now),
    invitedByName: names.get(invitation.invitedBy) ?? '',
  }));
}
