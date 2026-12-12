import { Injectable } from '@nestjs/common';
import type { InvitationStatuses } from '../../domain/invitation-statuses.js';
import type { OrganizationRoles } from '../../domain/organization-roles.js';
import { InvitationNotFoundError } from '../../domain/organizations.errors.js';
import { Clock } from '../ports/clock.js';
import { InvitationRepository } from '../ports/invitation.repository.js';
import { InvitationTokens } from '../ports/invitation-tokens.js';
import { OrganizationRepository } from '../ports/organization.repository.js';
import { UserDirectory } from '../ports/user-directory.js';
import { locateInvitation } from './locate-invitation.js';

export interface InvitationPreview {
  organizationName: string;
  /** Empty when the account of the inviter is deleted. */
  invitedByName: string;
  email: string;
  role: OrganizationRoles;
  status: InvitationStatuses;
  expiresAt: Date;
  accountExists: boolean;
}

/** Shows an invitation to anyone who holds its link. */
@Injectable()
export class ViewInvitationByTokenUseCase {
  constructor(
    private readonly organizations: OrganizationRepository,
    private readonly invitations: InvitationRepository,
    private readonly users: UserDirectory,
    private readonly tokens: InvitationTokens,
    private readonly clock: Clock,
  ) {}

  /** @throws InvitationNotFoundError when the token is unknown or its organization is deleted */
  async execute(command: { token: string }): Promise<InvitationPreview> {
    const invitation = await locateInvitation(this.invitations, this.tokens, command, null);
    const organization = await this.organizations.findById(invitation.organizationId);
    if (organization === null || organization.deletedAt !== null) {
      throw new InvitationNotFoundError('Invitation not found');
    }
    const [inviter] = await this.users.findByIds([invitation.invitedBy]);
    const account = await this.users.findByEmail(invitation.email);
    return {
      organizationName: organization.name.value,
      invitedByName: inviter?.name ?? '',
      email: invitation.email,
      role: invitation.role,
      status: invitation.statusAt(this.clock.now()),
      expiresAt: invitation.expiresAt,
      accountExists: account !== null,
    };
  }
}
