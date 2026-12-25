import { ConfidenceComponent, type ConfidenceInput } from './confidence-component.js';
import { FlowComponent } from './flow-component.js';
import { PaceComponent, type PaceInput } from './pace-component.js';
import type { PulseComponent } from './pulse-component.js';
import type { PulseConfig } from './pulse-config.js';
import { ScopeComponent, type ScopeInput } from './scope-component.js';
import { WipComponent } from './wip-component.js';

export enum PulseZones {
  Steady = 'steady',
  Skip = 'skip',
  Arrhythmia = 'arrhythmia',
}

function zoneOf(score: number, config: PulseConfig): PulseZones {
  if (score >= config.steadyFrom) return PulseZones.Steady;
  return score >= config.skipFrom ? PulseZones.Skip : PulseZones.Arrhythmia;
}

export interface SprintPulseInput extends PaceInput, ScopeInput, ConfidenceInput {}

/** The health of an active sprint: a score from 0 to 100 made of weighted components. */
export class SprintPulse {
  private constructor(
    readonly score: number,
    readonly zone: PulseZones,
    readonly components: readonly PulseComponent[],
  ) {}

  static measure(input: SprintPulseInput, config: PulseConfig): SprintPulse {
    const components = [
      PaceComponent.of(input, config),
      ScopeComponent.of(input, config),
      FlowComponent.of(input.issues, config),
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
    const score = Math.round(Number(((100 * sum) / weights).toFixed(9)));
    return new SprintPulse(score, zoneOf(score, config), components);
  }
}
