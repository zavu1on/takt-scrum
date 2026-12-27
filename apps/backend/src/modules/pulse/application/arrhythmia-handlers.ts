import { Injectable } from '@nestjs/common';
import type { CalendarDate } from '../../../shared/domain/calendar-date.js';

/** The saved Pulse of an active sprint has moved into the arrhythmia zone. */
export interface ArrhythmiaEvent {
  organizationId: string;
  projectId: string;
  sprintId: string;
  /** The day of the organization for which the Pulse was measured. */
  day: CalendarDate;
  score: number;
  occurredAt: Date;
}

export type ArrhythmiaHandler = (event: ArrhythmiaEvent) => Promise<void>;

/**
 * The only way for other contexts to learn about the arrhythmia of a sprint. Handlers run inside
 * the transaction that saves the Pulse, so an error in a handler rolls the saving back.
 */
@Injectable()
export class ArrhythmiaHandlers {
  private readonly handlers: ArrhythmiaHandler[] = [];

  register(handler: ArrhythmiaHandler): void {
    this.handlers.push(handler);
  }

  /** Calls the handlers one by one. */
  async notify(event: ArrhythmiaEvent): Promise<void> {
    for (const handler of this.handlers) {
      await handler(event);
    }
  }
}
