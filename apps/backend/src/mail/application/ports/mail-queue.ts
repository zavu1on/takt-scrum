import type { MailMessage } from '../../domain/mail-message.js';

/**
 * Puts a mail into a durable queue, so the caller does not wait for the mail server.
 * The current adapter works on pg-boss. If needed, for example when Redis appears
 * in the project as a cache, the adapter can be replaced by BullMQ with Redis
 * without changes in the consumers of this port.
 */
export abstract class MailQueue {
  abstract enqueue(message: MailMessage): Promise<void>;
}
