import type { RenderedMail } from '../domain/mail-message.js';
import { MailTransport } from '../application/ports/mail-transport.js';

export interface InMemoryMailTransportOptions {
  /** Number of first calls that fail, or `'always'`. */
  readonly failTimes?: number | 'always';
}

/** Fake transport: keeps sent mails in memory and can fail on demand. */
export class InMemoryMailTransport extends MailTransport {
  readonly sent: RenderedMail[] = [];
  private remainingFailures: number;

  constructor(options: InMemoryMailTransportOptions = {}) {
    super();
    this.remainingFailures = options.failTimes === 'always' ? Infinity : (options.failTimes ?? 0);
  }

  async send(mail: RenderedMail): Promise<void> {
    if (this.remainingFailures > 0) {
      this.remainingFailures -= 1;
      throw new Error('Mail server is unavailable');
    }
    this.sent.push(mail);
  }
}
