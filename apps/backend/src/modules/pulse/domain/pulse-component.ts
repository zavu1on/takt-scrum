export enum PulseComponentKinds {
  Pace = 'pace',
  Scope = 'scope',
  Flow = 'flow',
  Wip = 'wip',
  Confidence = 'confidence',
}

/** One part of the Pulse of a sprint. */
export abstract class PulseComponent {
  abstract readonly kind: PulseComponentKinds;

  protected constructor(
    readonly weight: number,
    /** From 0 to 1, or null when there is no data. */
    readonly value: number | null,
  ) {}
}

/** Keeps a ratio from 0 to 1. */
export function toShare(ratio: number): number {
  return Math.min(1, Math.max(0, ratio));
}
