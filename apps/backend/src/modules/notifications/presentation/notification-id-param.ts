import { z } from 'zod';
import { NotificationNotFoundError } from '../domain/notification.errors.js';

/** An id that is not a UUID cannot name a notification, so it gets the same 404 as an unknown one. */
export function notificationIdOf(value: string): string {
  if (!z.uuid().safeParse(value).success) {
    throw new NotificationNotFoundError('Notification not found');
  }
  return value;
}
