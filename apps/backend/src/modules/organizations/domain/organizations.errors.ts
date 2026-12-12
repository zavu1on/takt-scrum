import { DomainError } from '../../../shared/domain/domain-error.js';

/** The organization name is shorter than 2 or longer than 64 characters after trimming. */
export class InvalidOrganizationNameError extends DomainError {}

/** The slug breaks the format: 3 to 40 lowercase letters, digits and single hyphens inside. */
export class InvalidSlugError extends DomainError {}

/** Another organization, deleted or not, already uses the slug. */
export class SlugTakenError extends DomainError {}

/** The working days are empty, repeated or not ISO weekdays. */
export class InvalidWorkingDaysError extends DomainError {}

/** An organization must have exactly one active Owner. */
export class SingleOwnerViolationError extends DomainError {}

/** The organization does not exist, is deleted, or the user is not an active member of it. */
export class OrganizationNotFoundError extends DomainError {}

/** The role of the member is not enough for the action. */
export class ForbiddenRoleError extends DomainError {}

/** The uploaded file is not a JPEG, PNG or WebP image that can be processed. */
export class InvalidLogoImageError extends DomainError {}

/** The uploaded file is larger than the logo size limit. */
export class LogoTooLargeError extends DomainError {}

/** No uploaded logo exists under the given id. */
export class LogoNotFoundError extends DomainError {}

/** The Owner tried to leave. The ownership must be transferred first. */
export class OwnerCannotLeaveError extends DomainError {}

/** The role of the Owner cannot be changed with a role change. */
export class OwnerRoleLockedError extends DomainError {}

/** A member tried to remove their own membership with a removal request. */
export class CannotRemoveSelfError extends DomainError {}

/** The new Owner must be another active member of the same organization. */
export class InvalidTransferTargetError extends DomainError {}

/** Only the roles `admin` and `member` can be assigned with a role change. */
export class RoleNotAssignableError extends DomainError {}

/** The membership does not exist in the organization or is not active. */
export class MemberNotFoundError extends DomainError {}

/** The list of invited addresses is empty or longer than 20 after duplicates are removed. */
export class InvalidInviteeEmailsError extends DomainError {}

/** The inviter has not confirmed their email, so they cannot invite. */
export class EmailNotVerifiedError extends DomainError {}

/** The addresses already belong to active members of the organization. */
export class AlreadyMemberError extends DomainError {
  constructor(readonly emails: readonly string[]) {
    super('Some addresses already belong to members of the organization');
  }
}

/** The addresses already have a pending invitation to the organization. */
export class AlreadyInvitedError extends DomainError {
  constructor(readonly emails: readonly string[]) {
    super('Some addresses already have a pending invitation');
  }
}

/** No invitation exists for the token or id, or it is not visible to the caller. */
export class InvitationNotFoundError extends DomainError {}

/** The invitation passed its expiry time. */
export class InvitationExpiredError extends DomainError {}

/** The action needs a pending invitation, but the invitation has another status. */
export class InvitationNotPendingError extends DomainError {}

/** The invitation was sent to another email than the one of the user who answers. */
export class InvitationEmailMismatchError extends DomainError {}

/** The Owner cannot depart while other members are active. The ownership must be transferred first. */
export class OwnerHasMembersError extends DomainError {}
