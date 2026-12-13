import type { Invitation } from '../../domain/invitation.js';
import { InvitationNotFoundError } from '../../domain/organizations.errors.js';
import type { InvitationRepository } from '../ports/invitation.repository.js';

/**
 * Loads an invitation that belongs to the organization.
 * @throws InvitationNotFoundError when it is unknown or belongs to another organization
 */
export async function loadInvitationOf(
  invitations: InvitationRepository,
  organizationId: string,
  invitationId: string,
): Promise<Invitation> {
  const invitation = await invitations.findById(invitationId);
  if (invitation === null || invitation.organizationId !== organizationId) {
    throw new InvitationNotFoundError('Invitation not found');
  }
  return invitation;
}
