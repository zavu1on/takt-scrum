export enum PulseReasonKinds {
  Pace = 'pace',
  Scope = 'scope',
  Flow = 'flow',
  Wip = 'wip',
  Confidence = 'confidence',
  Participation = 'participation',
}

/** Why an issue in work counts as stuck. */
export enum PulseStuckStates {
  Blocked = 'blocked',
  Stale = 'stale',
}

/** The unit of a size: story points, or issues in a sprint without estimates. */
export enum PulseUnits {
  Points = 'points',
  Issues = 'issues',
}

/** Why a component has lowered the score, with the numbers of the sprint. */
abstract class BasePulseReason {
  abstract readonly kind: PulseReasonKinds;
}

/** The sprint is behind the ideal burndown. */
export class PaceReason extends BasePulseReason {
  readonly kind = PulseReasonKinds.Pace;

  constructor(
    readonly unit: PulseUnits,
    /** The lag as a share of the scope. */
    readonly lag: number,
    /** The lag in whole units, at least 1. */
    readonly size: number,
  ) {
    super();
  }
}

/** A part of the scope change. */
export interface ScopeChange {
  size: number;
  /** The size as a share of the commitment, which can be more than 1. */
  share: number;
}

/** The scope has changed after the start of the sprint. */
export class ScopeReason extends BasePulseReason {
  readonly kind = PulseReasonKinds.Scope;

  constructor(
    readonly unit: PulseUnits,
    /** New issues and grown estimates. */
    readonly added: ScopeChange,
    /** The whole removed size. */
    readonly removed: ScopeChange,
  ) {
    super();
  }
}

export interface PulseStuckIssue {
  id: string;
  number: number;
  title: string;
  /** A block wins over staleness, because a person has set it and given a reason. */
  state: PulseStuckStates;
}

/** Issues in work are blocked or have stopped moving. */
export class FlowReason extends BasePulseReason {
  readonly kind = PulseReasonKinds.Flow;

  constructor(
    /** The working days that an issue may be quiet before it counts as stale. */
    readonly quietDays: number,
    /** Blocked issues first, then by number. */
    readonly issues: readonly PulseStuckIssue[],
  ) {
    super();
  }
}

/** Some people have too much in progress. It names nobody on purpose. */
export class WipReason extends BasePulseReason {
  readonly kind = PulseReasonKinds.Wip;

  constructor(
    readonly people: number,
    /** How many issues one person may have in progress. */
    readonly limit: number,
  ) {
    super();
  }
}

/** The team is not confident. */
export class ConfidenceReason extends BasePulseReason {
  readonly kind = PulseReasonKinds.Confidence;

  constructor(
    /** The average level of the check-ins, from 1 to 5. */
    readonly average: number,
  ) {
    super();
  }
}

/** Too few people have checked in. */
export class ParticipationReason extends BasePulseReason {
  readonly kind = PulseReasonKinds.Participation;

  constructor(
    readonly authors: number,
    readonly participants: number,
    /** The length of the window of check-ins in working days. */
    readonly days: number,
  ) {
    super();
  }
}

export type PulseReason =
  | PaceReason
  | ScopeReason
  | FlowReason
  | WipReason
  | ConfidenceReason
  | ParticipationReason;
