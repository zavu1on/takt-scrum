import type { Invitation as InvitationRow } from '../../../generated/prisma/client.js';
import { InvitationStatuses } from '../domain/invitation-statuses.js';
import { Invitation } from '../domain/invitation.js';
import type { OrganizationRoles } from '../domain/organization-roles.js';

/** Converts between database rows and the `Invitation` aggregate. */
export const invitationMapper = {
  toDomain(row: InvitationRow): Invitation {
    return Invitation.restore({
      id: row.id,
      organizationId: row.organizationId,
      email: row.email,
      // The Prisma enums and the domain enums hold the same literal values.
      role: row.role as OrganizationRoles,
      status: row.status as InvitationStatuses,
      tokenHash: row.tokenHash,
      tokenNonce: row.tokenNonce,
      invitedBy: row.invitedBy,
      sentAt: row.sentAt,
      expiresAt: row.expiresAt,
      respondedAt: row.respondedAt,
    });
  },

  toColumns(invitation: Invitation) {
    return {
      organizationId: invitation.organizationId,
      email: invitation.email,
      role: invitation.role,
      status: invitation.status,
      tokenHash: invitation.tokenHash,
      tokenNonce: invitation.tokenNonce,
      invitedBy: invitation.invitedBy,
      sentAt: invitation.sentAt,
      expiresAt: invitation.expiresAt,
      respondedAt: invitation.respondedAt,
    };
  },
};
