import { Injectable } from '@nestjs/common';

/** A check-in that was saved in a sprint. */
export interface CheckInSent {
  organizationId: string;
  projectId: string;
  sprintId: string;
}

export type CheckInSentHandler = (event: CheckInSent) => Promise<void>;

/**
 * The only way for other contexts to learn that a check-in was sent. For a check-in with linked
 * issues the handlers run inside its transaction, so an error in a handler takes the check-in
 * back. Without linked issues there is no transaction: the check-in is already saved.
 */
@Injectable()
export class CheckInSentHandlers {
  private readonly handlers: CheckInSentHandler[] = [];

  register(handler: CheckInSentHandler): void {
    this.handlers.push(handler);
  }

  /** Calls the handlers one by one. */
  async notify(event: CheckInSent): Promise<void> {
    for (const handler of this.handlers) {
      await handler(event);
    }
  }
}
