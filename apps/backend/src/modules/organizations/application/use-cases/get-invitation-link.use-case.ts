import { Injectable } from '@nestjs/common';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import { InvitationNotPendingError } from '../../domain/organizations.errors.js';
import { Clock } from '../ports/clock.js';
import { InvitationLinks } from '../ports/invitation-links.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { InvitationTokens } from '../ports/invitation-tokens.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { loadInvitationOf } from './load-invitation.js';
import { asMember } from './organization-as-member.js';
import type { InvitationCommand } from './resend-invitation.use-case.js';

/** An Owner or an Admin reads the link of a pending invitation, the same as in the last mail. */
@Injectable()
export class GetInvitationLinkUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly tokens: InvitationTokens,
    private readonly links: InvitationLinks,
    private readonly clock: Clock,
  ) {}

  /**
   * @returns the absolute `/invite/{token}` URL
   * @throws OrganizationNotFoundError
   * @throws InvitationNotFoundError when the invitation is unknown or belongs to another organization
   * @throws InvitationNotPendingError when the invitation is not pending
   */
  async execute(command: InvitationCommand): Promise<string> {
    asMember(await this.organizations.findById(command.organizationId), command.membershipId);
    const invitation = await loadInvitationOf(
      this.invitations,
      command.organizationId,
      command.invitationId,
    );
    if (invitation.statusAt(this.clock.now()) !== InvitationStatuses.Pending) {
      throw new InvitationNotPendingError('The invitation is not pending');
    }
    return this.links.linkFor(this.tokens.tokenFor(invitation.id, invitation.tokenNonce));
  }
}
