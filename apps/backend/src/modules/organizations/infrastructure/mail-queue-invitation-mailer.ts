import { Injectable, Logger } from '@nestjs/common';
import { MailQueue } from '../../../mail/application/ports/mail-queue.js';
import { InvitationMessage, MailLocales } from '../../../mail/domain/mail-message.js';
import { type InvitationMail, InvitationMailer } from '../application/ports/invitation-mailer.js';

@Injectable()
export class MailQueueInvitationMailer extends InvitationMailer {
  private readonly logger = new Logger(MailQueueInvitationMailer.name);

  constructor(private readonly queue: MailQueue) {
    super();
  }

  async send(mail: InvitationMail): Promise<void> {
    try {
      await this.queue.enqueue(
        new InvitationMessage(
          mail.to,
          mail.inviterName,
          mail.organizationName,
          mail.url,
          mail.locale === MailLocales.En ? MailLocales.En : MailLocales.Ru,
        ),
      );
    } catch (error) {
      // The invitation is stored already. An Admin can send it again or copy the link.
      this.logger.error(
        'Could not queue an invitation mail',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
