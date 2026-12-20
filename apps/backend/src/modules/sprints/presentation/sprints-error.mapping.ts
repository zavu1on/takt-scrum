import type { SprintErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  InvalidCalendarDateError,
  InvalidSprintNameError,
  SprintEndsBeforeStartError,
} from '../domain/sprints.errors.js';

type SprintErrorMapping = DomainErrorMapping & { code?: SprintErrorCode };

/** HTTP status and `code` of the domain errors of the sprints context. */
export const SPRINT_ERROR_MAPPINGS: readonly SprintErrorMapping[] = [
  { error: InvalidSprintNameError, statusCode: 400 },
  { error: InvalidCalendarDateError, statusCode: 400 },
  { error: SprintEndsBeforeStartError, statusCode: 400, code: 'SPRINT_ENDS_BEFORE_START' },
];
