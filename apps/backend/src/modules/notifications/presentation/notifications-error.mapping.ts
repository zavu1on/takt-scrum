import type { NotificationErrorCode } from '@takt/contracts';
import type { DomainErrorMapping } from '../../../common/all-exceptions.filter.js';
import { NotificationNotFoundError } from '../domain/notification.errors.js';

type NotificationErrorMapping = DomainErrorMapping & { code?: NotificationErrorCode };

/** HTTP status and `code` of the domain errors of the notifications context. */
export const NOTIFICATION_ERROR_MAPPINGS: readonly NotificationErrorMapping[] = [
  { error: NotificationNotFoundError, statusCode: 404, code: 'NOTIFICATION_NOT_FOUND' },
];
