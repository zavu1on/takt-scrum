import { DomainError } from '../../../shared/domain/domain-error.js';

/** The sprint ends before it starts. */
export class SprintEndsBeforeStartError extends DomainError {}

/** The sprint name is empty or longer than 64 characters after trimming. */
export class InvalidSprintNameError extends DomainError {}

/** The sprint goal is empty or longer than 500 characters after trimming. */
export class InvalidSprintGoalError extends DomainError {}

/** The project has no such sprint. */
export class SprintNotFoundError extends DomainError {}

/** The sprint is not planned, so it cannot start. */
export class SprintNotPlannedError extends DomainError {}

/** Another sprint of the project is already active. */
export class ActiveSprintExistsError extends DomainError {}

/** The sprint has no issues, so it cannot start. */
export class SprintHasNoIssuesError extends DomainError {}

/** The sprint is not active, so it cannot be completed and its scope cannot record changes. */
export class SprintNotActiveError extends DomainError {}

/** The issue is not in the scope of the sprint, so it cannot leave it. */
export class IssueNotInSprintScopeError extends DomainError {}

/** The issue is already in the scope of the sprint, so it cannot join it again. */
export class IssueAlreadyInSprintScopeError extends DomainError {}

/** The score of a Pulse reading is not a whole number from 0 to 100. */
export class InvalidSprintPulseError extends DomainError {}

/** The burndown would have more than 366 days. */
export class SprintTooLongForBurndownError extends DomainError {}

/** The sprint is planned, so it has no burndown. */
export class SprintNotStartedError extends DomainError {}
