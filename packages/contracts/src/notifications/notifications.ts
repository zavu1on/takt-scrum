import { z } from 'zod';
import { issueStatusSchema, issueUserSchema } from '../issues/issues.js';
import { projectKeySchema } from '../projects/projects.js';
import { pulseScoreSchema } from '../pulse/pulse-reading.js';
import { sprintSchema } from '../sprints/sprints.js';

/** How many of the newest notifications one list response carries. */
export const NOTIFICATION_LIST_LIMIT = 50;

/** The issue a notification is about. The title is the current one. */
export const notificationIssueSchema = z.object({
  key: z.string(),
  projectKey: z.string(),
  title: z.string(),
});
export type NotificationIssue = z.infer<typeof notificationIssueSchema>;

/** The sprint a notification is about. The name is the current one. */
export const notificationSprintSchema = z.object({
  projectKey: projectKeySchema,
  number: sprintSchema.shape.number,
  name: sprintSchema.shape.name,
});
export type NotificationSprint = z.infer<typeof notificationSprintSchema>;

const notificationBase = {
  id: z.uuid(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
};

const issueNotificationBase = {
  ...notificationBase,
  /** Null when the author has deleted the account. */
  actor: issueUserSchema.nullable(),
  issue: notificationIssueSchema,
};

/** One notification. The text of a comment is never a part of it. */
export const notificationSchema = z.discriminatedUnion('type', [
  z.object({ ...issueNotificationBase, type: z.literal('issue_assigned') }),
  z.object({ ...issueNotificationBase, type: z.literal('comment_mention') }),
  z.object({ ...issueNotificationBase, type: z.literal('issue_commented') }),
  z.object({
    ...issueNotificationBase,
    type: z.literal('issue_status_changed'),
    from: issueStatusSchema,
    to: issueStatusSchema,
  }),
  /** Says how a sprint is doing, so it has no author and no issue. `score` is from the moment of the alert. */
  z.object({
    ...notificationBase,
    type: z.literal('sprint_arrhythmia'),
    sprint: notificationSprintSchema,
    score: pulseScoreSchema,
  }),
]);
export type Notification = z.infer<typeof notificationSchema>;

/** Notifications go from the newest to the oldest. `unreadCount` also counts those outside the list. */
export const notificationsResponseSchema = z.object({
  notifications: z.array(notificationSchema),
  unreadCount: z.int().nonnegative(),
});
export type NotificationsResponse = z.infer<typeof notificationsResponseSchema>;

/** Marks as read everything up to `through`, the newest notification the user has seen. */
export const readAllNotificationsRequestSchema = z.strictObject({ through: z.uuid() });
export type ReadAllNotificationsRequest = z.infer<typeof readAllNotificationsRequestSchema>;

export const NOTIFICATION_ERROR_CODES = ['NOTIFICATION_NOT_FOUND'] as const;
export const notificationErrorCodeSchema = z.enum(NOTIFICATION_ERROR_CODES);
export type NotificationErrorCode = z.infer<typeof notificationErrorCodeSchema>;
