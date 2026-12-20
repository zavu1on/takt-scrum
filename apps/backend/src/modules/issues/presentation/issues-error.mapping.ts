import type { IssueErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import {
  AnchorIssueNotFoundError,
  AssigneeNotEligibleError,
  BlockingIssueNotFoundError,
  CommentBodyEmptyError,
  CommentBodyTooLargeError,
  CommentNotAuthorError,
  CommentNotFoundError,
  EpicCannotBeEstimatedError,
  EpicCannotHaveEpicError,
  EpicHasChildrenError,
  EpicNotFoundError,
  InvalidAcceptanceCriteriaError,
  InvalidBlockReasonError,
  InvalidIssueDescriptionError,
  InvalidIssueLabelsError,
  InvalidLabelNameError,
  LabelNameTakenError,
  LabelNotFoundError,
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
  { error: InvalidIssueDescriptionError, statusCode: 400 },
  { error: InvalidAcceptanceCriteriaError, statusCode: 400 },
  { error: InvalidIssueLabelsError, statusCode: 400 },
  { error: InvalidLabelNameError, statusCode: 400 },
  { error: EpicCannotHaveEpicError, statusCode: 400, code: 'EPIC_CANNOT_HAVE_EPIC' },
  { error: EpicNotFoundError, statusCode: 400, code: 'EPIC_NOT_FOUND' },
  { error: AssigneeNotEligibleError, statusCode: 400, code: 'ASSIGNEE_NOT_ELIGIBLE' },
  { error: LabelNotFoundError, statusCode: 400, code: 'LABEL_NOT_FOUND' },
  { error: EpicHasChildrenError, statusCode: 409, code: 'EPIC_HAS_CHILDREN' },
  { error: LabelNameTakenError, statusCode: 409, code: 'LABEL_NAME_TAKEN' },
  { error: IssueNotFoundError, statusCode: 404, code: 'ISSUE_NOT_FOUND' },
  { error: AnchorIssueNotFoundError, statusCode: 404, code: 'ANCHOR_ISSUE_NOT_FOUND' },
  { error: IssueCannotFollowItselfError, statusCode: 400, code: 'ISSUE_CANNOT_FOLLOW_ITSELF' },
  { error: InvalidBlockReasonError, statusCode: 400 },
  { error: BlockingIssueNotFoundError, statusCode: 400, code: 'BLOCKING_ISSUE_NOT_FOUND' },
  { error: CommentBodyEmptyError, statusCode: 400 },
  { error: CommentBodyTooLargeError, statusCode: 400 },
  { error: CommentNotAuthorError, statusCode: 403, code: 'COMMENT_NOT_AUTHOR' },
  { error: CommentNotFoundError, statusCode: 404, code: 'COMMENT_NOT_FOUND' },
];
