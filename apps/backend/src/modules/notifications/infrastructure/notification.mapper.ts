import type { Prisma } from '../../../generated/prisma/client.js';
import { CalendarDate } from '../../../shared/domain/calendar-date.js';
import {
  CommentMentionNotification,
  IssueAssignedNotification,
  IssueCommentedNotification,
  IssueStatusChangedNotification,
  NotificationTypes,
  SprintArrhythmiaNotification,
  type Notification,
  type NotificationState,
} from '../domain/notification.js';

/** A row of `notifications`. */
export interface NotificationRow extends NotificationState {
  /** Null for a kind that tells about no action of a user. */
  actorId: string | null;
  type: string;
  entityType: string;
  commentId: string | null;
  day: Date | null;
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

function parseScore(payload: unknown): number {
  const value = payload as { score?: unknown } | null;
  return typeof value?.score === 'number' ? value.score : fail('an arrhythmia needs a score');
}

function toSprintNotification(row: NotificationRow): Notification {
  const { type, entityType: _, actorId: __, commentId: ___, day, payload, ...state } = row;
  if (type !== NotificationTypes.SprintArrhythmia)
    return fail(`unknown kind "${type}" of a sprint`);
  if (day === null) return fail(`"${type}" needs a day`);
  return SprintArrhythmiaNotification.restore(state, {
    day: CalendarDate.parse(day.toISOString().slice(0, 10)),
    score: parseScore(payload),
  });
}

function toIssueNotification(row: NotificationRow): Notification {
  const { type, entityType: _, actorId, commentId, day: __, payload, ...common } = row;
  if (actorId === null) return fail(`"${type}" needs an author`);
  const state = { ...common, actorId };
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
      return fail(`unknown kind "${type}" of an issue`);
  }
}

export const notificationMapper = {
  /** @throws Error on a kind, an entity or a payload that the code does not know */
  toDomain(row: NotificationRow): Notification {
    switch (row.entityType) {
      case 'issue':
        return toIssueNotification(row);
      case 'sprint':
        return toSprintNotification(row);
      default:
        return fail(`unknown entity "${row.entityType}"`);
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
      day: notification.day === null ? null : new Date(notification.day.toString()),
      payload: notification.payload,
      readAt: notification.readAt,
      createdAt: notification.createdAt,
    };
  },
};
