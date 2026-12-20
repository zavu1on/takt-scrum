import { DomainError } from '../../../shared/domain/domain-error.js';

/** The text is not an existing calendar day in the form YYYY-MM-DD. */
export class InvalidCalendarDateError extends DomainError {}

/** The sprint ends before it starts. */
export class SprintEndsBeforeStartError extends DomainError {}

/** The sprint name is empty or longer than 64 characters after trimming. */
export class InvalidSprintNameError extends DomainError {}
