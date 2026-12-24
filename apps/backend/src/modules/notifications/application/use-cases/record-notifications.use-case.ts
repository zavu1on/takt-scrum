import { Injectable } from '@nestjs/common';
import { newId } from '../../../../shared/domain/id.js';
import type { NotifiableAction } from '../../domain/notifiable-action.js';
import { NotificationComposer } from '../../domain/notification-composer.js';
import { NotificationRepository } from '../ports/notification.repository.js';

/** Creates the notifications of one action, inside the transaction of that action. */
@Injectable()
export class RecordNotificationsUseCase {
  private readonly composer = new NotificationComposer();

  constructor(private readonly notifications: NotificationRepository) {}

  async execute(action: NotifiableAction): Promise<void> {
    // The ids are made here, right before the insert, so their order is close to the commit order.
    await this.notifications.add(this.composer.compose(action, newId));
  }
}
