/**
 * Weights of the components of the sprint Pulse and the limits they are measured against. The values
 * come from the product requirements. A calibration changes them here, together with the tests.
 */
export class PulseConfig {
  readonly paceWeight: number = 0.35;
  readonly scopeWeight: number = 0.2;
  readonly flowWeight: number = 0.2;
  readonly wipWeight: number = 0.1;
  readonly confidenceWeight: number = 0.15;

  /** The lag behind the ideal burndown, as a share of the scope, that gives a pace of 0. */
  readonly paceLagLimit: number = 0.3;
  /** The pace weighs less while the elapsed share of the sprint is below this. */
  readonly paceSmoothingShare: number = 0.2;
  readonly paceSmoothingFactor: number = 0.5;

  readonly scopeChangeLimit: number = 0.25;
  /** How much of the removed size counts as a change. */
  readonly removedShare: number = 0.5;

  readonly stuckShareLimit: number = 0.5;
  /** An assignee with more issues in progress than this is overloaded. */
  readonly wipLimit: number = 2;

  /** How much of the confidence value comes from the levels; the rest comes from participation. */
  readonly confidenceLevelShare: number = 0.7;
  /** How many of the last working days give the check-ins that count. */
  readonly confidenceWindowDays: number = 2;

  /** The lowest score of the steady zone. */
  readonly steadyFrom: number = 80;
  /** The lowest score of the skip zone; a lower score is arrhythmia. */
  readonly skipFrom: number = 50;

  /** A component is a reason when it takes more than this from the score, from 0 to 1. */
  readonly reasonLossAbove: number = 0.03;
  readonly maxReasons: number = 3;

  /** The daily snapshot is taken when the organization reaches this hour of a working day. */
  readonly snapshotHour: number = 18;

  /** An older saved Pulse is measured again, so changes without an event get into it. */
  readonly savedMaxAgeMinutes: number = 15;

  static default(): PulseConfig {
    return new PulseConfig();
  }
}
