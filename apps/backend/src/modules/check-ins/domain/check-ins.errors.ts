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
