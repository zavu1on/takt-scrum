import { DomainError } from '../../../shared/domain/domain-error.js';

/** An answer of a check-in is empty or longer than 2000 characters after trimming. */
export class InvalidCheckInTextError extends DomainError {}

/** The confidence is not a whole number from 1 to 5. */
export class InvalidConfidenceError extends DomainError {}

/** The sprint is planned or completed, so it takes no check-ins. */
export class CheckInSprintNotActiveError extends DomainError {}

/** Today is not a working day of the organization. */
export class NotWorkingDayError extends DomainError {}

/** The project has no such sprint. */
export class CheckInSprintNotFoundError extends DomainError {}

/** The author already sent a check-in to this sprint today. */
export class CheckInAlreadySentError extends DomainError {}

/** A check-in names more than 10 issues, or one issue twice. */
export class InvalidLinkedIssuesError extends DomainError {}

/** A check-in names issues but gives no blockers text, which is the reason of their block. */
export class MissingBlockersTextError extends DomainError {}

/** Named issues are not open issues of the sprint, so nothing is saved and nothing is blocked. */
export class CheckInIssuesUnavailableError extends DomainError {
  constructor(readonly issueIds: readonly string[]) {
    super('Some issues can no longer be blocked');
  }
}
