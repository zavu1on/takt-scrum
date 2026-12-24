import type { Prisma } from '../../../generated/prisma/client.js';
import {
  CommentMentionNotification,
  IssueAssignedNotification,
  IssueCommentedNotification,
  IssueStatusChangedNotification,
  NotificationTypes,
  type Notification,
  type NotificationState,
} from '../domain/notification.js';

/** A row of `notifications`. */
export interface NotificationRow extends NotificationState {
  type: string;
  entityType: string;
  commentId: string | null;
  payload: unknown;
}

function fail(message: string): never {
  throw new Error(`Invalid notification: ${message}`);
}

function parseStatusChange(payload: unknown): { from: string; to: string } {
  const value = payload as { from?: unknown; to?: unknown } | null;
  if (typeof value?.from === 'string' && typeof value.to === 'string') {
    return { from: value.from, to: value.to };
  }
  return fail('a status change needs both statuses');
}

export const notificationMapper = {
  /** @throws Error on a kind, an entity or a payload that the code does not know */
  toDomain(row: NotificationRow): Notification {
    const { type, entityType, commentId, payload, ...state } = row;
    if (entityType !== 'issue') return fail(`unknown entity "${entityType}"`);
    const comment = () => commentId ?? fail(`"${type}" needs a comment`);
    switch (type) {
      case NotificationTypes.IssueAssigned:
        return IssueAssignedNotification.restore(state);
      case NotificationTypes.IssueStatusChanged:
        return IssueStatusChangedNotification.restore(state, parseStatusChange(payload));
      case NotificationTypes.CommentMention:
        return CommentMentionNotification.restore(state, comment());
      case NotificationTypes.IssueCommented:
        return IssueCommentedNotification.restore(state, comment());
      default:
        return fail(`unknown kind "${type}"`);
    }
  },

  toColumns(notification: Notification): Prisma.NotificationUncheckedCreateInput {
    return {
      id: notification.id,
      organizationId: notification.organizationId,
      projectId: notification.projectId,
      userId: notification.userId,
      actorId: notification.actorId,
      type: notification.type,
      entityType: notification.entityType,
      entityId: notification.entityId,
      commentId: notification.commentId,
      payload: notification.payload,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    };
  },
};
