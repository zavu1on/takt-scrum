import { DomainError } from './domain-error.js';

/** The text is not an existing calendar day in the form YYYY-MM-DD. */
export class InvalidCalendarDateError extends DomainError {}

/** The working days are empty, repeated or not ISO weekdays. */
export class InvalidWorkingDaysError extends DomainError {}
