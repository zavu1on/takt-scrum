import { ConfidenceComponent, type ConfidenceInput } from './confidence-component.js';
import { FlowComponent, type FlowInput } from './flow-component.js';
import { PaceComponent, type PaceInput } from './pace-component.js';
import { type PulseComponent, type PulseComponentKinds, withoutNoise } from './pulse-component.js';
import type { PulseConfig } from './pulse-config.js';
import type { PulseReason } from './pulse-reason.js';
import { ScopeComponent, type ScopeInput } from './scope-component.js';
import { WipComponent } from './wip-component.js';

export enum PulseZones {
  Steady = 'steady',
  Skip = 'skip',
  Arrhythmia = 'arrhythmia',
}

export function zoneOf(score: number, config: PulseConfig): PulseZones {
  if (score >= config.steadyFrom) return PulseZones.Steady;
  return score >= config.skipFrom ? PulseZones.Skip : PulseZones.Arrhythmia;
}

/** The largest losses first; the sort is stable, so equal losses keep the order of components. */
function reasonsOf(components: readonly PulseComponent[], config: PulseConfig): PulseReason[] {
  return components
    .filter((component) => component.loss > config.reasonLossAbove)
    .toSorted((first, second) => second.loss - first.loss)
    .map((component) => component.reason())
    .filter((reason) => reason !== null)
    .slice(0, config.maxReasons);
}

export interface SprintPulseInput extends PaceInput, ScopeInput, FlowInput, ConfidenceInput {}

/** One component as it takes part in the score. */
export interface PulseShare {
  kind: PulseComponentKinds;
  value: number | null;
  /** The part of the weights of the components with data, or null without data. */
  weight: number | null;
}

/** The health of an active sprint: a score from 0 to 100 made of weighted components. */
export class SprintPulse {
  private constructor(
    readonly score: number,
    readonly zone: PulseZones,
    readonly components: readonly PulseComponent[],
    /** All components in the order of the response; the weights with data add up to 1. */
    readonly breakdown: readonly PulseShare[],
    /** Why the score has dropped, the most important reason first. */
    readonly reasons: readonly PulseReason[],
  ) {}

  static measure(input: SprintPulseInput, config: PulseConfig): SprintPulse {
    const components = [
      PaceComponent.of(input, config),
      ScopeComponent.of(input, config),
      FlowComponent.of(input, config),
      WipComponent.of(input.issues, config),
      ConfidenceComponent.of(input, config),
    ];
    let sum = 0;
    let weights = 0;
    for (const { weight, value } of components) {
      if (value === null) continue;
      sum += weight * value;
      weights += weight;
    }
    // Floating point math can put an exact half just below it, so the noise goes away before rounding.
    const score = Math.round(withoutNoise((100 * sum) / weights));
    const breakdown = components.map(({ kind, value, weight }) => ({
      kind,
      value,
      weight: value === null ? null : weight / weights,
    }));
    const reasons = reasonsOf(components, config);
    return new SprintPulse(score, zoneOf(score, config), components, breakdown, reasons);
  }
}
