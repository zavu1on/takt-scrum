import {
  CommentMentionNotification,
  IssueAssignedNotification,
  IssueCommentedNotification,
  IssueStatusChangedNotification,
  SprintArrhythmiaNotification,
  type Notification,
} from './notification.js';
import type { SprintArrhythmia, SprintMember } from './sprint-arrhythmia.js';
import {
  CommentAdded,
  IssueChanged,
  MentionsAdded,
  type ActionOnIssue,
  type MentioningAction,
  type NotifiableAction,
} from './notifiable-action.js';

/** Turns an action into notifications. All rules about who is notified live here. */
export class NotificationComposer {
  /** @param newId creates the id of each notification */
  compose(action: NotifiableAction, newId: () => string): Notification[] {
    if (action instanceof IssueChanged) return this.ofIssueChange(action, newId);
    if (action instanceof CommentAdded) return this.ofComment(action, newId);
    if (action instanceof MentionsAdded) return this.ofMentions(action, newId);
    throw new Error(`Unknown kind of action: ${action.kind}`);
  }

  /**
   * The Lead and the Scrum Master of the project are told, each of them once. No action of a user
   * is described, so also the one whose action lowered the score is told.
   * @param members the explicit members of the project of the sprint
   * @param newId creates the id of each notification
   */
  composeArrhythmia(
    arrhythmia: SprintArrhythmia,
    members: readonly SprintMember[],
    newId: () => string,
  ): SprintArrhythmiaNotification[] {
    const { organizationId, projectId, sprintId, day, score, occurredAt } = arrhythmia;
    return members
      .filter(({ role, scrumRole }) => role === 'lead' || scrumRole === 'scrum_master')
      .map(({ userId }) =>
        SprintArrhythmiaNotification.create(
          {
            id: newId(),
            organizationId,
            projectId,
            userId,
            entityId: sprintId,
            createdAt: occurredAt,
          },
          { day, score },
        ),
      );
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

  private ofMentions(action: MentioningAction, newId: () => string): Notification[] {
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
