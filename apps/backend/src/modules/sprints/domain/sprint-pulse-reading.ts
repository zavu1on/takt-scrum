import { InvalidSprintPulseError } from './sprints.errors.js';

export enum SprintPulseZones {
  Steady = 'steady',
  Skip = 'skip',
  Arrhythmia = 'arrhythmia',
}

/**
 * The Pulse of a sprint at one moment, as the sprints context keeps and shows it. The pulse context
 * sets the zone, so a later change of its thresholds does not change a stored reading.
 */
export class SprintPulseReading {
  private constructor(
    readonly score: number,
    readonly zone: SprintPulseZones,
  ) {}

  /** @throws InvalidSprintPulseError when the score is not a whole number from 0 to 100 */
  static of(score: number, zone: SprintPulseZones): SprintPulseReading {
    if (!Number.isInteger(score) || score < 0 || score > 100) {
      throw new InvalidSprintPulseError('A Pulse score is a whole number from 0 to 100');
    }
    return new SprintPulseReading(score, zone);
  }

  /** Wraps a stored reading without checks. */
  static restore(score: number, zone: SprintPulseZones): SprintPulseReading {
    return new SprintPulseReading(score, zone);
  }
}
