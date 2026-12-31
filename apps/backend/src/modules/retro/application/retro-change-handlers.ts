import { Injectable } from '@nestjs/common';

/** A card of a retro of the project was added, edited or removed. */
export interface RetroChange {
  organizationId: string;
  projectId: string;
}

export type RetroChangeHandler = (change: RetroChange) => Promise<void>;

/**
 * The only way for other contexts to learn that a retro changed. Handlers run inside the
 * transaction of the action, so an error in a handler rolls the action back.
 */
@Injectable()
export class RetroChangeHandlers {
  private readonly handlers: RetroChangeHandler[] = [];

  register(handler: RetroChangeHandler): void {
    this.handlers.push(handler);
  }

  /** Calls the handlers one by one. */
  async notify(change: RetroChange): Promise<void> {
    for (const handler of this.handlers) {
      await handler(change);
    }
  }
}
