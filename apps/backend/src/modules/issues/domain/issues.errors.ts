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

/** The description document is larger than 65 536 bytes in JSON. */
export class InvalidIssueDescriptionError extends DomainError {}

/** The acceptance criteria break the text length or the count limit. */
export class InvalidAcceptanceCriteriaError extends DomainError {}

/** The issue has more than 10 labels. */
export class InvalidIssueLabelsError extends DomainError {}

/** An epic cannot belong to another epic. */
export class EpicCannotHaveEpicError extends DomainError {}

/** An epic with child issues cannot change its type. */
export class EpicHasChildrenError extends DomainError {}

/** The issue chosen as the epic is not an epic of the project. */
export class EpicNotFoundError extends DomainError {}

/** The label name is empty or longer than 30 characters after trimming. */
export class InvalidLabelNameError extends DomainError {}

/** The project already has a label with this name, compared without case. */
export class LabelNameTakenError extends DomainError {}

/** The user chosen as the assignee is not a Lead or a Member of the project. */
export class AssigneeNotEligibleError extends DomainError {}

/** A label chosen for the issue is not a label of the project. */
export class LabelNotFoundError extends DomainError {}

/** The comment is not on the issue of the request, or it was deleted. */
export class CommentNotFoundError extends DomainError {}

/** Only the author may edit or delete a comment. */
export class CommentNotAuthorError extends DomainError {}

/** The comment has no text and no mention. */
export class CommentBodyEmptyError extends DomainError {}

/** The comment document is larger than 65 536 bytes in JSON. */
export class CommentBodyTooLargeError extends DomainError {}

/** The block reason is empty or longer than 500 characters after trimming. */
export class InvalidBlockReasonError extends DomainError {}

/** The issue chosen as the blocker is not an issue of the project, or it is the issue itself. */
export class BlockingIssueNotFoundError extends DomainError {}

/** An epic cannot be in a sprint, and an issue of a sprint cannot become an epic. */
export class EpicCannotBeInSprintError extends DomainError {}

/** The sprint is not a sprint of the project of the request. */
export class SprintNotFoundError extends DomainError {}

/** Issues can be moved only into a planned sprint. */
export class SprintNotPlannedError extends DomainError {}

/** The issue is not in the active sprint of its project, so the board cannot move it. */
export class IssueNotOnBoardError extends DomainError {}

/** Some of the issues are not open issues of the sprint, so none of them was changed. */
export class SprintIssuesUnavailableError extends DomainError {
  constructor(readonly issueIds: readonly string[]) {
    super('Some issues are not open in the sprint');
  }
}

/** The example project is written only in the languages of `ExampleLocales`. */
export class UnknownExampleLocaleError extends DomainError {}
