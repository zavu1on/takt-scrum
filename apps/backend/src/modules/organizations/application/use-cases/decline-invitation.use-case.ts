import { Injectable } from '@nestjs/common';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { InvitationTokens } from '../ports/invitation-tokens.js';
import { type AnswerInvitationCommand, locateInvitation } from './locate-invitation.js';

/** The invitee declines a pending invitation. No membership is created. */
@Injectable()
export class DeclineInvitationUseCase {
  constructor(
    private readonly invitations: InvitationRepository,
    private readonly tokens: InvitationTokens,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws InvitationNotFoundError when the invitation is unknown or hidden from the user
   * @throws InvitationExpiredError when the term is over
   * @throws InvitationNotPendingError when the invitation is already answered or revoked
   * @throws InvitationEmailMismatchError when the email of the user is not the invited one
   */
  async execute(command: AnswerInvitationCommand): Promise<void> {
    const invitation = await locateInvitation(
      this.invitations,
      this.tokens,
      command.ref,
      command.user,
    );
    invitation.decline(command.user.email, this.clock.now());
    await this.invitations.save(invitation);
  }
}
