import type { ProfileErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  AvatarNotFoundError,
  AvatarTooLargeError,
  DeletionEmailMismatchError,
  DeletionPasswordInvalidError,
  DeletionReauthRequiredError,
  DeletionSoleOwnerError,
  InvalidAvatarImageError,
  InvalidDisplayNameError,
  InvalidTimeZoneError,
  UserProfileNotFoundError,
} from '../domain/profile.errors.js';

type ProfileErrorMapping = DomainErrorMapping & { code?: ProfileErrorCode };

/** HTTP status and `code` of the domain errors of the profile context. */
export const PROFILE_ERROR_MAPPINGS: readonly ProfileErrorMapping[] = [
  { error: InvalidDisplayNameError, statusCode: 400 },
  { error: InvalidTimeZoneError, statusCode: 400 },
  { error: UserProfileNotFoundError, statusCode: 404 },
  { error: InvalidAvatarImageError, statusCode: 400, code: 'AVATAR_INVALID_IMAGE' },
  { error: AvatarTooLargeError, statusCode: 413, code: 'AVATAR_TOO_LARGE' },
  { error: AvatarNotFoundError, statusCode: 404 },
  { error: DeletionPasswordInvalidError, statusCode: 400, code: 'DELETION_PASSWORD_INVALID' },
  { error: DeletionEmailMismatchError, statusCode: 400, code: 'DELETION_EMAIL_MISMATCH' },
  { error: DeletionReauthRequiredError, statusCode: 403, code: 'DELETION_REAUTH_REQUIRED' },
  {
    error: DeletionSoleOwnerError,
    statusCode: 409,
    code: 'DELETION_SOLE_OWNER',
    details: (error: DeletionSoleOwnerError) => ({
      organizations: error.organizations.map(({ name, slug }) => ({ name, slug })),
    }),
  },
];
