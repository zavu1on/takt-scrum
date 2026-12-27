import type { PulseReason } from './pulse-reason.js';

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

  /** How much the component takes from the score, before the weights are shared out. */
  get loss(): number {
    return this.value === null ? 0 : withoutNoise(this.weight * (1 - this.value));
  }

  /** The explanation of the loss of this component, or null when there is nothing to say. */
  abstract reason(): PulseReason | null;
}

/** Removes the floating point noise, so that equal amounts compare as equal. */
export function withoutNoise(amount: number): number {
  return Number(amount.toFixed(9));
}

/** Keeps a ratio from 0 to 1. */
export function toShare(ratio: number): number {
  return Math.min(1, Math.max(0, ratio));
}
