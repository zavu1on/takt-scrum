import type { PulseCalculation, SavedPulse } from '../../domain/saved-pulse.js';

/** A new calculation of the Pulse of a sprint. The store sets the time of the saving itself. */
export type PulseCalculationToSave = Omit<PulseCalculation, 'ageMinutes'> & {
  organizationId: string;
  sprintId: string;
};

/** What a saved calculation has taken the place of. */
export interface ReplacedPulse {
  /** The score that was saved before, or null when this is the first Pulse of the sprint. */
  previousScore: number | null;
}

/**
 * The saved Pulse of the sprints, at most one per sprint. Numbers of calculations and of changes
 * come from one sequence, so their order tells whether a calculation has seen a change.
 */
export abstract class SavedPulses {
  /** @returns the saved Pulse by sprint id; a sprint without one is left out */
  abstract find(sprintIds: readonly string[]): Promise<Map<string, SavedPulse>>;

  /** A calculation takes its number before it reads the data of the sprint. */
  abstract nextNumber(): Promise<number>;

  /**
   * Saves the calculation unless a later one is already saved. It keeps the last change.
   * Call it inside a `UnitOfWork`: other writers of the sprint wait until its end.
   * @returns what the calculation has replaced, or null when it was not saved
   */
  abstract save(calculation: PulseCalculationToSave): Promise<ReplacedPulse | null>;

  /** Records that the sprint has changed. Call it after the change is committed. */
  abstract markChanged(organizationId: string, sprintId: string): Promise<void>;
}
