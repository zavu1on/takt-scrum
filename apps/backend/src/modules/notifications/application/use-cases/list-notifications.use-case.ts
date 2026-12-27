import { Injectable } from '@nestjs/common';
import { NOTIFICATION_LIST_LIMIT } from '@takt/contracts';
import {
  IssueNotification,
  SprintArrhythmiaNotification,
  type Notification,
} from '../../domain/notification.js';
import { IssueRefs } from '../ports/issue-refs.js';
import { type NotificationUser, NotificationUsers } from '../ports/notification-users.js';
import { NotificationRepository } from '../ports/notification.repository.js';
import { SprintRefs } from '../ports/sprint-refs.js';
import { VisibleProjects } from '../ports/visible-projects.js';

export interface ListNotificationsCommand {
  organizationId: string;
  membershipId: string;
  userId: string;
}

/** A notification with the current data of its issue and of its author. */
export interface IssueNotificationView {
  notification: IssueNotification;
  issue: { key: string; projectKey: string; title: string };
  /** Null when the author has deleted the account. */
  actor: NotificationUser | null;
}

/** A notification with the current data of its sprint. */
export interface SprintNotificationView {
  notification: SprintArrhythmiaNotification;
  sprint: { projectKey: string; number: number; name: string };
}

export type NotificationView = IssueNotificationView | SprintNotificationView;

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
    private readonly sprints: SprintRefs,
  ) {}

  async execute(command: ListNotificationsCommand): Promise<NotificationList> {
    const { organizationId, membershipId, userId } = command;
    const projects = await this.projects.listFor(organizationId, membershipId);
    const visible = { userId, organizationId, projectIds: projects.map(({ id }) => id) };
    const [latest, unreadCount] = await Promise.all([
      this.notifications.latest(visible, NOTIFICATION_LIST_LIMIT),
      this.notifications.countUnread(visible),
    ]);
    const aboutIssues = latest.filter((item) => item instanceof IssueNotification);
    const aboutSprints = latest.filter((item) => item instanceof SprintArrhythmiaNotification);
    const unique = (ids: string[]) => [...new Set(ids)];
    const [issues, users, sprints] = await Promise.all([
      this.issues.findByIds(organizationId, unique(aboutIssues.map((item) => item.entityId))),
      this.users.findByIds(unique(aboutIssues.map((item) => item.actorId))),
      this.sprints.findByIds(organizationId, unique(aboutSprints.map((item) => item.entityId))),
    ]);
    const issuesById = new Map(issues.map((issue) => [issue.id, issue]));
    const sprintsById = new Map(sprints.map((sprint) => [sprint.id, sprint]));
    const usersById = new Map(users.map((user) => [user.userId, user]));
    const keys = new Map(projects.map(({ id, key }) => [id, key]));

    const viewOf = (notification: Notification): NotificationView[] => {
      const projectKey = keys.get(notification.projectId)!;
      if (notification instanceof SprintArrhythmiaNotification) {
        const sprint = sprintsById.get(notification.entityId);
        if (sprint === undefined) return [];
        const { number, name } = sprint;
        return [{ notification, sprint: { projectKey, number, name } }];
      }
      const issue = issuesById.get(notification.entityId);
      // The issue was deleted between the two reads. The next refresh drops the notification.
      if (issue === undefined || !(notification instanceof IssueNotification)) return [];
      return [
        {
          notification,
          issue: { key: `${projectKey}-${issue.number}`, projectKey, title: issue.title },
          actor: usersById.get(notification.actorId) ?? null,
        },
      ];
    };
    return { notifications: latest.flatMap(viewOf), unreadCount };
  }
}
