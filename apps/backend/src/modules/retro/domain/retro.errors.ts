import { DomainError } from '../../../shared/domain/domain-error.js';

export class RetroSprintNotFoundError extends DomainError {}

/** A planned or an active sprint has no retro. */
export class RetroSprintNotCompletedError extends DomainError {}

export class InvalidRetroCardTextError extends DomainError {}

/** The retro already holds the most cards it may. */
export class RetroCardLimitReachedError extends DomainError {}

/** The retro of the sprint has no such card. */
export class RetroCardNotFoundError extends DomainError {}

/** The card belongs to someone else, and the user may not do this to it. */
export class RetroCardNotAuthorError extends DomainError {}
