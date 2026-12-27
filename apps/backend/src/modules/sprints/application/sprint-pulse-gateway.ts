import { Injectable } from '@nestjs/common';
import type { SprintPulseReading } from '../domain/sprint-pulse-reading.js';

export interface SprintPulseRequest {
  organizationId: string;
  /** The project key finds the participants of the sprint. */
  sprints: readonly { sprintId: string; projectId: string; projectKey: string }[];
}

/** What the sprints context needs from the pulse context. */
export interface SprintPulseSource {
  /**
   * Takes no row locks and does not check who asks.
   * @returns the Pulse at this moment by sprint id; a sprint that is not active is left out
   */
  measure(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>>;

  /**
   * Gives the saved Pulse while it is fresh, and measures and saves it otherwise. It does not
   * check who asks.
   * @returns the Pulse by sprint id; a sprint that is not active is left out
   */
  current(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>>;
}

/**
 * The only way for the sprints context to reach the Pulse. The pulse context binds the source in
 * `onModuleInit`, because it imports the sprints module and a reverse import would be a cycle.
 */
@Injectable()
export class SprintPulseGateway implements SprintPulseSource {
  private source: SprintPulseSource | null = null;

  bind(source: SprintPulseSource): void {
    this.source = source;
  }

  async measure(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>> {
    return this.bound().measure(request);
  }

  async current(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>> {
    return this.bound().current(request);
  }

  private bound(): SprintPulseSource {
    if (this.source === null) {
      throw new Error('No sprint Pulse source is bound');
    }
    return this.source;
  }
}
