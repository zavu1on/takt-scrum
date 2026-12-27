import type { CheckInErrorCode, SprintErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  CheckInAlreadySentError,
  CheckInIssuesUnavailableError,
  CheckInSprintNotActiveError,
  CheckInSprintNotFoundError,
  InvalidCheckInTextError,
  InvalidConfidenceError,
  InvalidLinkedIssuesError,
  MissingBlockersTextError,
  NotWorkingDayError,
} from '../domain/check-ins.errors.js';

type CheckInErrorMapping = DomainErrorMapping & { code?: CheckInErrorCode | SprintErrorCode };

/** HTTP status and `code` of the domain errors of the check-ins context. */
export const CHECK_IN_ERROR_MAPPINGS: readonly CheckInErrorMapping[] = [
  { error: InvalidCheckInTextError, statusCode: 400 },
  { error: InvalidConfidenceError, statusCode: 400 },
  { error: InvalidLinkedIssuesError, statusCode: 400 },
  { error: MissingBlockersTextError, statusCode: 400 },
  { error: CheckInSprintNotFoundError, statusCode: 404, code: 'SPRINT_NOT_FOUND' },
  { error: CheckInSprintNotActiveError, statusCode: 409, code: 'SPRINT_NOT_ACTIVE' },
  { error: NotWorkingDayError, statusCode: 409, code: 'CHECK_IN_NOT_WORKING_DAY' },
  { error: CheckInAlreadySentError, statusCode: 409, code: 'CHECK_IN_ALREADY_SENT' },
  {
    error: CheckInIssuesUnavailableError,
    statusCode: 409,
    code: 'CHECK_IN_ISSUES_UNAVAILABLE',
    details: (error: CheckInIssuesUnavailableError) => ({ issueIds: error.issueIds }),
  },
];
