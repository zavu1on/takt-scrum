import {
  type PulseCalculationToSave,
  type ReplacedPulse,
  SavedPulses,
} from '../application/ports/saved-pulses.js';
import { type PulseCalculation, SavedPulse } from '../domain/saved-pulse.js';

interface Row {
  changedNo: number;
  calculation: PulseCalculation | null;
}

/** Calculations are saved "just now"; a test makes them older with `age`. */
export class InMemorySavedPulses extends SavedPulses {
  private readonly rows = new Map<string, Row>();
  private numbers = 0;

  /** Test helper: says how long ago the calculation of the sprint was saved. */
  age(sprintId: string, ageMinutes: number): void {
    const { calculation } = this.rows.get(sprintId)!;
    this.rows.get(sprintId)!.calculation = { ...calculation!, ageMinutes };
  }

  async find(sprintIds: readonly string[]): Promise<Map<string, SavedPulse>> {
    return new Map(
      sprintIds.flatMap((sprintId) => {
        const row = this.rows.get(sprintId);
        if (row === undefined) return [];
        return [[sprintId, new SavedPulse(sprintId, row.changedNo, row.calculation)] as const];
      }),
    );
  }

  async nextNumber(): Promise<number> {
    this.numbers += 1;
    return this.numbers;
  }

  async save(saving: PulseCalculationToSave): Promise<ReplacedPulse | null> {
    const { sprintId, day, score, breakdown, reasons, measuredNo } = saving;
    const calculation = { day, score, breakdown, reasons, measuredNo };
    const row = this.rows.get(sprintId) ?? { changedNo: 0, calculation: null };
    if (row.calculation !== null && row.calculation.measuredNo >= calculation.measuredNo) {
      return null;
    }
    this.rows.set(sprintId, { ...row, calculation: { ...calculation, ageMinutes: 0 } });
    return { previousScore: row.calculation?.score ?? null };
  }

  async markChanged(_organizationId: string, sprintId: string): Promise<void> {
    const row = this.rows.get(sprintId) ?? { changedNo: 0, calculation: null };
    this.rows.set(sprintId, { ...row, changedNo: await this.nextNumber() });
  }
}
