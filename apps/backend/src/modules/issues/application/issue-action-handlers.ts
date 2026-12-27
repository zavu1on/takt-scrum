import { Injectable } from '@nestjs/common';
import type { IssueStatuses } from '../domain/issue-enums.js';

/** Fields that every action on an issue has. */
interface ActionOnIssue {
  organizationId: string;
  projectId: string;
  issueId: string;
  /** The user who did the action. */
  actorUserId: string;
  occurredAt: Date;
}

/**
 * One change of the card or of the board, or the release of an assignee. It describes the whole
 * action, so a handler can pick one thing to say about it.
 */
export type IssueChangedAction = ActionOnIssue & {
  kind: 'issueChanged';
  /** The sprint of the issue after the change. */
  sprintId: string | null;
  /** The assignee after the change. */
  assigneeId: string | null;
  /** True when the action made another user the assignee. */
  assigned: boolean;
  statusChange: { from: IssueStatuses; to: IssueStatuses } | null;
};

/** A new comment of an issue. */
export type CommentAddedAction = ActionOnIssue & {
  kind: 'commentAdded';
  commentId: string;
  /** The assignee of the issue at the time of the comment. */
  assigneeId: string | null;
  /** The members of the project whom the comment mentions. */
  mentionedUserIds: string[];
};

/** An edit of a comment that mentions members whom it did not mention before. */
export type MentionsAddedAction = ActionOnIssue & {
  kind: 'mentionsAdded';
  commentId: string;
  /** Only the newly mentioned members. */
  mentionedUserIds: string[];
};

/** The issue was deleted, together with all its comments. */
export type IssueDeletedAction = ActionOnIssue & {
  kind: 'issueDeleted';
  /** The sprint that the issue was in. */
  sprintId: string | null;
};

/** The issue moved from the backlog or a sprint into another one. `null` is the backlog. */
export type IssueSprintChangedAction = ActionOnIssue & {
  kind: 'issueSprintChanged';
  fromSprintId: string | null;
  toSprintId: string | null;
};

/** The issue got or lost its block, or the reason or the blocking issue of the block changed. */
export type IssueBlockChangedAction = ActionOnIssue & {
  kind: 'issueBlockChanged';
  /** The sprint of the issue. */
  sprintId: string | null;
};

/** A comment of an issue was deleted. */
export type CommentDeletedAction = ActionOnIssue & {
  kind: 'commentDeleted';
  commentId: string;
};

/** What happened to an issue. A new kind of action is added here. */
export type IssueAction =
  | IssueChangedAction
  | CommentAddedAction
  | MentionsAddedAction
  | IssueDeletedAction
  | IssueSprintChangedAction
  | IssueBlockChangedAction
  | CommentDeletedAction;

export type IssueActionHandler = (action: IssueAction) => Promise<void>;

/**
 * The only way for other contexts to learn what happened to issues. Handlers run inside the
 * transaction of the action, so an error in a handler rolls the action back.
 */
@Injectable()
export class IssueActionHandlers {
  private readonly handlers: IssueActionHandler[] = [];

  register(handler: IssueActionHandler): void {
    this.handlers.push(handler);
  }

  /** Calls the handlers one by one. */
  async notify(action: IssueAction): Promise<void> {
    for (const handler of this.handlers) {
      await handler(action);
    }
  }
}
