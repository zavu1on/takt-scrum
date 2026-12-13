import type { RenderedMail } from '../../domain/mail-message.js';

/**
 * Sends one finished mail to the mail server. The adapter adds the sender
 * address from the configuration. It throws when the server rejects the mail.
 */
export abstract class MailTransport {
  abstract send(mail: RenderedMail): Promise<void>;
}
