import type { InvitationErrorCode, OrganizationErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  AlreadyInvitedError,
  AlreadyMemberError,
  CannotRemoveSelfError,
  EmailNotVerifiedError,
  InvalidInviteeEmailsError,
  InvitationEmailMismatchError,
  InvitationExpiredError,
  InvitationNotFoundError,
  InvitationNotPendingError,
  InvalidOrganizationNameError,
  ForbiddenRoleError,
  InvalidTransferTargetError,
  MemberNotFoundError,
  OwnerCannotLeaveError,
  OwnerRoleLockedError,
  RoleNotAssignableError,
  InvalidLogoImageError,
  InvalidSlugError,
  LogoNotFoundError,
  LogoTooLargeError,
  OrganizationNotFoundError,
  SlugTakenError,
} from '../domain/organizations.errors.js';
import { InvalidWorkingDaysError } from '../../../shared/domain/calendar.errors.js';

type OrganizationErrorMapping = DomainErrorMapping & {
  code?: OrganizationErrorCode | InvitationErrorCode;
};

/** HTTP status and `code` of the domain errors of the organizations context. */
export const ORGANIZATION_ERROR_MAPPINGS: readonly OrganizationErrorMapping[] = [
  { error: InvalidOrganizationNameError, statusCode: 400 },
  { error: InvalidWorkingDaysError, statusCode: 400 },
  { error: InvalidSlugError, statusCode: 400, code: 'INVALID_SLUG' },
  { error: SlugTakenError, statusCode: 409, code: 'SLUG_TAKEN' },
  { error: OrganizationNotFoundError, statusCode: 404, code: 'ORGANIZATION_NOT_FOUND' },
  { error: ForbiddenRoleError, statusCode: 403, code: 'FORBIDDEN_ROLE' },
  { error: InvalidLogoImageError, statusCode: 400, code: 'LOGO_INVALID_IMAGE' },
  { error: LogoTooLargeError, statusCode: 413, code: 'LOGO_TOO_LARGE' },
  { error: LogoNotFoundError, statusCode: 404 },
  { error: OwnerCannotLeaveError, statusCode: 409, code: 'OWNER_CANNOT_LEAVE' },
  { error: OwnerRoleLockedError, statusCode: 409, code: 'OWNER_ROLE_LOCKED' },
  { error: CannotRemoveSelfError, statusCode: 409, code: 'CANNOT_REMOVE_SELF' },
  { error: InvalidTransferTargetError, statusCode: 400, code: 'INVALID_TRANSFER_TARGET' },
  { error: RoleNotAssignableError, statusCode: 400 },
  { error: MemberNotFoundError, statusCode: 404 },
  { error: InvalidInviteeEmailsError, statusCode: 400 },
  { error: EmailNotVerifiedError, statusCode: 403, code: 'EMAIL_NOT_VERIFIED' },
  {
    error: AlreadyMemberError,
    statusCode: 409,
    code: 'ALREADY_MEMBER',
    details: (error: AlreadyMemberError) => ({ emails: error.emails }),
  },
  {
    error: AlreadyInvitedError,
    statusCode: 409,
    code: 'ALREADY_INVITED',
    details: (error: AlreadyInvitedError) => ({ emails: error.emails }),
  },
  { error: InvitationNotFoundError, statusCode: 404, code: 'INVITATION_NOT_FOUND' },
  { error: InvitationExpiredError, statusCode: 410, code: 'INVITATION_EXPIRED' },
  { error: InvitationNotPendingError, statusCode: 409, code: 'INVITATION_NOT_PENDING' },
  { error: InvitationEmailMismatchError, statusCode: 403, code: 'INVITATION_EMAIL_MISMATCH' },
];
