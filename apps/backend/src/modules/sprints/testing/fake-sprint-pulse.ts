import type { SprintPulseRequest, SprintPulseSource } from '../application/sprint-pulse-gateway.js';
import { SprintPulseReading, SprintPulseZones } from '../domain/sprint-pulse-reading.js';

/** Fake of the Pulse source: a sprint has a healthy Pulse unless a test says otherwise. */
export class FakeSprintPulse implements SprintPulseSource {
  readonly requests: SprintPulseRequest[] = [];
  private readonly readings = new Map<string, SprintPulseReading | null>();

  /** Test helper: the Pulse of a sprint; `null` is a sprint that is not active any more. */
  readingOf(sprintId: string, reading: SprintPulseReading | null): void {
    this.readings.set(sprintId, reading);
  }

  measure(request: SprintPulseRequest): Promise<Map<string, SprintPulseReading>> {
    this.requests.push(request);
    const measured = request.sprints.flatMap(({ sprintId }) => {
      const stored = this.readings.get(sprintId);
      const reading =
        stored === undefined ? SprintPulseReading.of(100, SprintPulseZones.Steady) : stored;
      return reading === null ? [] : [[sprintId, reading] as const];
    });
    return Promise.resolve(new Map(measured));
  }
}
