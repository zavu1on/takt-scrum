import type { Invitation } from '../../domain/invitation.js';
import { InvitationNotFoundError } from '../../domain/organizations.errors.js';
import type { InvitationRepository } from '../ports/invitation.repository.js';
import type { InvitationTokens } from '../ports/invitation-tokens.js';

/** The user who answers an invitation, as the session describes them. */
export interface InvitationAnswerer {
  id: string;
  email: string;
  emailVerified: boolean;
}

/** An invitation named by the secret token of its link, or by its id from the incoming list. */
export type InvitationRef = { token: string } | { invitationId: string };

export interface AnswerInvitationCommand {
  user: InvitationAnswerer;
  ref: InvitationRef;
}

/**
 * Finds the invitation that the reference names.
 * An id is accepted only for an invitation to the confirmed email of the user, because the list
 * of incoming invitations shows nothing else. A token needs no such check: the link proves access.
 * @throws InvitationNotFoundError when nothing matches
 */
export async function locateInvitation(
  invitations: InvitationRepository,
  tokens: InvitationTokens,
  ref: InvitationRef,
  user: InvitationAnswerer | null,
): Promise<Invitation> {
  if ('token' in ref) {
    const found = await invitations.findByTokenHash(tokens.hash(ref.token));
    if (found === null) throw new InvitationNotFoundError('Invitation not found');
    return found;
  }
  const found = await invitations.findById(ref.invitationId);
  const visible =
    found !== null &&
    user !== null &&
    user.emailVerified &&
    found.email === user.email.trim().toLowerCase();
  if (!visible) throw new InvitationNotFoundError('Invitation not found');
  return found;
}
