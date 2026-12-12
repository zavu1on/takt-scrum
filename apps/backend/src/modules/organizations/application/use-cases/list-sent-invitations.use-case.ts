import { Injectable } from '@nestjs/common';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { asMember } from './organization-as-member.js';
import { type SentInvitationView, toSentInvitationViews } from './sent-invitation-view.js';

export interface InvitationsCommand {
  organizationId: string;
  /** Membership of the acting member. */
  membershipId: string;
}

/** Lists the invitations that an organization has sent, except accepted ones. */
@Injectable()
export class ListSentInvitationsUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly users: UserDirectory,
    private readonly clock: Clock,
  ) {}

  /** @throws OrganizationNotFoundError */
  async execute(command: InvitationsCommand): Promise<SentInvitationView[]> {
    asMember(await this.organizations.findById(command.organizationId), command.membershipId);
    const list = await this.invitations.listByOrganization(command.organizationId);
    return toSentInvitationViews(list, this.users, this.clock.now());
  }
}
