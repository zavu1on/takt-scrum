import { Injectable } from '@nestjs/common';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';

/** Stores the `expired` status of every pending invitation whose term is over. */
@Injectable()
export class ExpireInvitationsUseCase {
  constructor(
    private readonly invitations: InvitationRepository,
    private readonly clock: Clock,
  ) {}

  async execute(): Promise<void> {
    await this.invitations.expireOverdue(this.clock.now());
  }
}
