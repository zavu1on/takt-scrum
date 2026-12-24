import { Injectable } from '@nestjs/common';
import { NotificationNotFoundError } from '../../domain/notification.errors.js';
import { Clock } from '../ports/clock.js';
import { NotificationRepository } from '../ports/notification.repository.js';

export interface MarkNotificationReadCommand {
  organizationId: string;
  userId: string;
  notificationId: string;
}

/** Marks one notification of the user as read. A second call changes nothing. */
@Injectable()
export class MarkNotificationReadUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly clock: Clock,
  ) {}

  /** @throws NotificationNotFoundError when the user has no such notification here */
  async execute(command: MarkNotificationReadCommand): Promise<void> {
    const notification = await this.notifications.findOwn(
      command.notificationId,
      command.userId,
      command.organizationId,
    );
    if (notification === null) throw new NotificationNotFoundError('Notification not found');
    notification.markRead(this.clock.now());
    await this.notifications.saveRead(notification);
  }
}
