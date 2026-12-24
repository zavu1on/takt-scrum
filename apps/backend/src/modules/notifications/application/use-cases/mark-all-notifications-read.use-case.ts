import { Injectable } from '@nestjs/common';
import { Clock } from '../ports/clock.js';
import { NotificationRepository } from '../ports/notification.repository.js';
import { VisibleProjects } from '../ports/visible-projects.js';

export interface MarkAllNotificationsReadCommand {
  organizationId: string;
  membershipId: string;
  userId: string;
  /** The id of the newest notification the user has seen. */
  through: string;
}

/** Marks as read what the user has seen. Newer notifications stay unread. */
@Injectable()
export class MarkAllNotificationsReadUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly projects: VisibleProjects,
    private readonly clock: Clock,
  ) {}

  async execute(command: MarkAllNotificationsReadCommand): Promise<void> {
    const { organizationId, membershipId, userId, through } = command;
    const projects = await this.projects.listFor(organizationId, membershipId);
    await this.notifications.markReadThrough(
      { userId, organizationId, projectIds: projects.map(({ id }) => id) },
      through,
      this.clock.now(),
    );
  }
}
