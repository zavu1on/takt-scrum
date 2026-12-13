import { Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { AppConfig } from '../../config/app-config.service.js';
import { MailTransport } from '../application/ports/mail-transport.js';
import type { RenderedMail } from '../domain/mail-message.js';
import { DEFAULT_MAIL_QUEUE_OPTIONS } from './mail-queue-options.js';

/** Sends mail over SMTP. The sender address and server come from `AppConfig`. */
@Injectable()
export class NodemailerMailTransport extends MailTransport {
  private readonly transporter: Transporter;

  constructor(private readonly config: AppConfig) {
    super();

    this.transporter = createTransport({
      // A pool lets parallel queue workers send at the same time over reusable connections.
      pool: true,
      maxConnections: DEFAULT_MAIL_QUEUE_OPTIONS.workerConcurrency,
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      auth:
        config.smtpUser !== undefined && config.smtpPass !== undefined
          ? { user: config.smtpUser, pass: config.smtpPass }
          : undefined,
    });
  }

  async send(mail: RenderedMail): Promise<void> {
    await this.transporter.sendMail({
      from: this.config.mailFrom,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
  }
}
