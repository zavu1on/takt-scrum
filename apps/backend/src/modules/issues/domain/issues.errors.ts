import { DomainError } from '../../../shared/domain/domain-error.js';

/** The issue title is empty or longer than 255 characters after trimming. */
export class InvalidIssueTitleError extends DomainError {}

/** The estimate is not a value of the story points scale. */
export class InvalidStoryPointsError extends DomainError {}

/** An epic cannot carry an estimate: its work is carried by its child issues. */
export class EpicCannotBeEstimatedError extends DomainError {}

/** The backlog rank is empty or has characters outside 0-9 and a-z. */
export class InvalidBacklogRankError extends DomainError {}

/** The issue is not in the project of the request. */
export class IssueNotFoundError extends DomainError {}

/** The issue to put another one after is not in the project of the request. */
export class AnchorIssueNotFoundError extends DomainError {}

/** An issue cannot be put after itself. */
export class IssueCannotFollowItselfError extends DomainError {}
