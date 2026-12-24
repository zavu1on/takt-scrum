import { Injectable } from '@nestjs/common';
import { NOTIFICATION_LIST_LIMIT } from '@takt/contracts';
import type { Notification } from '../../domain/notification.js';
import { IssueRefs } from '../ports/issue-refs.js';
import { type NotificationUser, NotificationUsers } from '../ports/notification-users.js';
import { NotificationRepository } from '../ports/notification.repository.js';
import { VisibleProjects } from '../ports/visible-projects.js';

export interface ListNotificationsCommand {
  organizationId: string;
  membershipId: string;
  userId: string;
}

/** A notification with the current data of its issue and of its author. */
export interface NotificationView {
  notification: Notification;
  issue: { key: string; projectKey: string; title: string };
  /** Null when the author has deleted the account. */
  actor: NotificationUser | null;
}

export interface NotificationList {
  notifications: NotificationView[];
  unreadCount: number;
}

/** Reads the newest notifications of the user in an organization. Takes no locks. */
@Injectable()
export class ListNotificationsUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly projects: VisibleProjects,
    private readonly issues: IssueRefs,
    private readonly users: NotificationUsers,
  ) {}

  async execute(command: ListNotificationsCommand): Promise<NotificationList> {
    const { organizationId, membershipId, userId } = command;
    const projects = await this.projects.listFor(organizationId, membershipId);
    const visible = { userId, organizationId, projectIds: projects.map(({ id }) => id) };
    const [latest, unreadCount] = await Promise.all([
      this.notifications.latest(visible, NOTIFICATION_LIST_LIMIT),
      this.notifications.countUnread(visible),
    ]);
    const [issues, users] = await Promise.all([
      this.issues.findByIds(organizationId, [...new Set(latest.map((item) => item.entityId))]),
      this.users.findByIds([...new Set(latest.map((item) => item.actorId))]),
    ]);
    const issuesById = new Map(issues.map((issue) => [issue.id, issue]));
    const usersById = new Map(users.map((user) => [user.userId, user]));
    const keys = new Map(projects.map(({ id, key }) => [id, key]));

    const views = latest.flatMap((notification) => {
      const issue = issuesById.get(notification.entityId);
      // The issue was deleted between the two reads. The next refresh drops the notification.
      if (issue === undefined) return [];
      const projectKey = keys.get(notification.projectId)!;
      return [
        {
          notification,
          issue: { key: `${projectKey}-${issue.number}`, projectKey, title: issue.title },
          actor: usersById.get(notification.actorId) ?? null,
        },
      ];
    });
    return { notifications: views, unreadCount };
  }
}
