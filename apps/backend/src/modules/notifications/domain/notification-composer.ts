import {
  CommentMentionNotification,
  IssueAssignedNotification,
  IssueCommentedNotification,
  IssueStatusChangedNotification,
  type Notification,
} from './notification.js';

/** Fields that every action on an issue has. */
interface ActionOnIssue {
  organizationId: string;
  projectId: string;
  issueId: string;
  /** The user who did the action. */
  actorUserId: string;
  occurredAt: Date;
}

type IssueChanged = ActionOnIssue & {
  kind: 'issueChanged';
  /** The assignee after the change. */
  assigneeId: string | null;
  /** True when the action made another user the assignee. */
  assigned: boolean;
  statusChange: { from: string; to: string } | null;
};

type CommentAdded = ActionOnIssue & {
  kind: 'commentAdded';
  commentId: string;
  /** The assignee of the issue at the time of the comment. */
  assigneeId: string | null;
  /** The members of the project whom the comment mentions. */
  mentionedUserIds: readonly string[];
};

type MentionsAdded = ActionOnIssue & {
  kind: 'mentionsAdded';
  commentId: string;
  /** Only the members whom the comment did not mention before the edit. */
  mentionedUserIds: readonly string[];
};

/** One whole action that can lead to notifications. */
export type NotifiableAction = IssueChanged | CommentAdded | MentionsAdded;

/** Turns an action into notifications. All rules about who is notified live here. */
export class NotificationComposer {
  /** @param newId creates the id of each notification */
  compose(action: NotifiableAction, newId: () => string): Notification[] {
    switch (action.kind) {
      case 'issueChanged':
        return this.ofIssueChange(action, newId);
      case 'commentAdded':
        return this.ofComment(action, newId);
      case 'mentionsAdded':
        return this.ofMentions(action, newId);
    }
  }

  private ofIssueChange(action: IssueChanged, newId: () => string): Notification[] {
    const { assigneeId, statusChange } = action;
    // Nobody is notified about an own action.
    if (assigneeId === null || assigneeId === action.actorUserId) return [];
    // One action gives one notification: the assignment matters more than the status.
    if (action.assigned) {
      return [IssueAssignedNotification.create(this.about(action, assigneeId, newId))];
    }
    if (statusChange === null) return [];
    return [
      IssueStatusChangedNotification.create(this.about(action, assigneeId, newId), statusChange),
    ];
  }

  private ofComment(action: CommentAdded, newId: () => string): Notification[] {
    const { assigneeId, commentId, actorUserId, mentionedUserIds } = action;
    const notifications = this.ofMentions(action, newId);
    // A mention matters more than a comment in the own issue.
    if (
      assigneeId !== null &&
      assigneeId !== actorUserId &&
      !mentionedUserIds.includes(assigneeId)
    ) {
      notifications.push(
        IssueCommentedNotification.create(this.about(action, assigneeId, newId), commentId),
      );
    }
    return notifications;
  }

  private ofMentions(action: CommentAdded | MentionsAdded, newId: () => string): Notification[] {
    return [...new Set(action.mentionedUserIds)]
      .filter((userId) => userId !== action.actorUserId)
      .map((userId) =>
        CommentMentionNotification.create(this.about(action, userId, newId), action.commentId),
      );
  }

  private about(action: ActionOnIssue, userId: string, newId: () => string) {
    return {
      id: newId(),
      organizationId: action.organizationId,
      projectId: action.projectId,
      userId,
      actorId: action.actorUserId,
      entityId: action.issueId,
      createdAt: action.occurredAt,
    };
  }
}
