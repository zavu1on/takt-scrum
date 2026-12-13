import { Injectable } from '@nestjs/common';
import type { Invitation } from '../../domain/invitation.js';
import { InvitationStatuses } from '../../domain/invitation-statuses.js';
import type { Organization } from '../../domain/organization.js';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import type { InvitationAnswerer } from './locate-invitation.js';

/** An invitation in the list of the invited user. */
export interface IncomingInvitationView {
  invitation: Invitation;
  organization: Organization;
  /** Empty when the account of the inviter is deleted. */
  invitedByName: string;
}

/** Lists the pending invitations to the confirmed email of the user. */
@Injectable()
export class ListIncomingInvitationsUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly users: UserDirectory,
    private readonly clock: Clock,
  ) {}

  /** @returns an empty list when the email of the user is not confirmed */
  async execute(command: { user: InvitationAnswerer }): Promise<IncomingInvitationView[]> {
    if (!command.user.emailVerified) return [];
    const now = this.clock.now();
    const stored = await this.invitations.findPendingByEmail(
      command.user.email.trim().toLowerCase(),
    );
    const pending = stored.filter((item) => item.statusAt(now) === InvitationStatuses.Pending);
    const inviters = await this.users.findByIds([
      ...new Set(pending.map((item) => item.invitedBy)),
    ]);
    const names = new Map(inviters.map((user) => [user.id, user.name]));
    const views: IncomingInvitationView[] = [];
    for (const invitation of pending) {
      const organization = await this.organizations.findById(invitation.organizationId);
      if (organization === null || organization.deletedAt !== null) continue;
      views.push({
        invitation,
        organization,
        invitedByName: names.get(invitation.invitedBy) ?? '',
      });
    }
    return views;
  }
}
