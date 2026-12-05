import { Injectable } from '@nestjs/common';
import type { MailMessage } from '../../domain/mail-message.js';
import { MailTransport } from '../ports/mail-transport.js';

/** Renders a queued mail and sends it. Transport errors are not caught, so the queue retries. */
@Injectable()
export class DeliverMailUseCase {
  constructor(private readonly transport: MailTransport) {}

  async execute(message: MailMessage): Promise<void> {
    await this.transport.send(message.render());
  }
}
