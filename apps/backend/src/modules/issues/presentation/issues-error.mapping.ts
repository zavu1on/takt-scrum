import type { IssueErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  AnchorIssueNotFoundError,
  EpicCannotBeEstimatedError,
  IssueCannotFollowItselfError,
  IssueNotFoundError,
  InvalidIssueTitleError,
  InvalidStoryPointsError,
} from '../domain/issues.errors.js';

type IssueErrorMapping = DomainErrorMapping & { code?: IssueErrorCode };

/** HTTP status and `code` of the domain errors of the issues context. */
export const ISSUE_ERROR_MAPPINGS: readonly IssueErrorMapping[] = [
  { error: InvalidIssueTitleError, statusCode: 400 },
  { error: InvalidStoryPointsError, statusCode: 400 },
  { error: EpicCannotBeEstimatedError, statusCode: 400, code: 'EPIC_CANNOT_BE_ESTIMATED' },
  { error: IssueNotFoundError, statusCode: 404, code: 'ISSUE_NOT_FOUND' },
  { error: AnchorIssueNotFoundError, statusCode: 404, code: 'ANCHOR_ISSUE_NOT_FOUND' },
  { error: IssueCannotFollowItselfError, statusCode: 400, code: 'ISSUE_CANNOT_FOLLOW_ITSELF' },
];
