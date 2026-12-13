import { MailQueue } from '../application/ports/mail-queue.js';
import type { MailMessage } from '../domain/mail-message.js';

/** Fake queue: keeps enqueued messages in memory so tests can read them. */
export class RecordingMailQueue extends MailQueue {
  readonly messages: MailMessage[] = [];

  async enqueue(message: MailMessage): Promise<void> {
    this.messages.push(message);
  }

  /** The newest message sent to the address, or `undefined`. */
  lastTo(address: string): MailMessage | undefined {
    return this.messages.findLast((message) => message.to === address);
  }

  clear(): void {
    this.messages.length = 0;
  }
}
