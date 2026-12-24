import { Injectable } from '@nestjs/common';
import {
  NotificationRepository,
  type RemovedNotifications,
} from '../ports/notification.repository.js';

/**
 * Removes notifications about deleted content or of departed members, inside the transaction of
 * that action.
 */
@Injectable()
export class RemoveNotificationsUseCase {
  constructor(private readonly notifications: NotificationRepository) {}

  async execute(removed: RemovedNotifications): Promise<void> {
    await this.notifications.remove(removed);
  }
}
