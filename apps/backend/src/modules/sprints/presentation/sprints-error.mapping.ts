import type { SprintErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  ActiveSprintExistsError,
  InvalidSprintGoalError,
  InvalidSprintNameError,
  SprintEndsBeforeStartError,
  SprintHasNoIssuesError,
  SprintNotActiveError,
  SprintNotFoundError,
  SprintNotPlannedError,
  SprintNotStartedError,
  SprintTooLongForBurndownError,
} from '../domain/sprints.errors.js';
import { InvalidCalendarDateError } from '../../../shared/domain/calendar.errors.js';

type SprintErrorMapping = DomainErrorMapping & { code?: SprintErrorCode };

/** HTTP status and `code` of the domain errors of the sprints context. */
export const SPRINT_ERROR_MAPPINGS: readonly SprintErrorMapping[] = [
  { error: InvalidSprintNameError, statusCode: 400 },
  { error: InvalidSprintGoalError, statusCode: 400 },
  { error: InvalidCalendarDateError, statusCode: 400 },
  { error: SprintEndsBeforeStartError, statusCode: 400, code: 'SPRINT_ENDS_BEFORE_START' },
  { error: SprintNotFoundError, statusCode: 404, code: 'SPRINT_NOT_FOUND' },
  { error: SprintNotPlannedError, statusCode: 409, code: 'SPRINT_NOT_PLANNED' },
  { error: SprintNotActiveError, statusCode: 409, code: 'SPRINT_NOT_ACTIVE' },
  { error: ActiveSprintExistsError, statusCode: 409, code: 'ACTIVE_SPRINT_EXISTS' },
  { error: SprintHasNoIssuesError, statusCode: 409, code: 'SPRINT_HAS_NO_ISSUES' },
  { error: SprintNotStartedError, statusCode: 409, code: 'SPRINT_NOT_STARTED' },
  { error: SprintTooLongForBurndownError, statusCode: 409, code: 'SPRINT_TOO_LONG' },
];
