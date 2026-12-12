import { DomainError } from '../../../shared/domain/domain-error.js';

/** The uploaded file is not a JPEG, PNG or WebP image that can be processed. */
export class InvalidAvatarImageError extends DomainError {}

/** The display name is empty after trimming or longer than 64 characters. */
export class InvalidDisplayNameError extends DomainError {}

/** The time zone is not an IANA time zone name. */
export class InvalidTimeZoneError extends DomainError {}

/** No profile exists for the given user. */
export class UserProfileNotFoundError extends DomainError {}

/** No uploaded avatar exists under the given id. */
export class AvatarNotFoundError extends DomainError {}

/** The uploaded file is larger than the avatar size limit. */
export class AvatarTooLargeError extends DomainError {}

/** The password for the deletion is wrong or missing. */
export class DeletionPasswordInvalidError extends DomainError {}

/** The email for the deletion is not the email of the account. */
export class DeletionEmailMismatchError extends DomainError {}

/** The session is too old to confirm the deletion, so the user must sign in again. */
export class DeletionReauthRequiredError extends DomainError {}

/** The user is the Owner of organizations with other active members, so the account stays. */
export class DeletionSoleOwnerError extends DomainError {
  constructor(readonly organizations: readonly { name: string; slug: string }[]) {
    super('Transfer the ownership of your organizations before deleting the account');
  }
}
