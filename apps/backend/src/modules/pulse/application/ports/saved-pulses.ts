import type { PulseCalculation, SavedPulse } from '../../domain/saved-pulse.js';

/** A new calculation of the Pulse of a sprint. The store sets the time of the saving itself. */
export type PulseCalculationToSave = Omit<PulseCalculation, 'ageMinutes'> & {
  organizationId: string;
  sprintId: string;
};

/**
 * The saved Pulse of the sprints, at most one per sprint. Numbers of calculations and of changes
 * come from one sequence, so their order tells whether a calculation has seen a change.
 */
export abstract class SavedPulses {
  /** @returns the saved Pulse by sprint id; a sprint without one is left out */
  abstract find(sprintIds: readonly string[]): Promise<Map<string, SavedPulse>>;

  /** A calculation takes its number before it reads the data of the sprint. */
  abstract nextNumber(): Promise<number>;

  /** Saves the calculation unless a later one is already saved. It keeps the last change. */
  abstract save(calculation: PulseCalculationToSave): Promise<void>;

  /** Records that the sprint has changed. Call it after the change is committed. */
  abstract markChanged(organizationId: string, sprintId: string): Promise<void>;
}
