import type { PulseConfig } from './pulse-config.js';
import { PulseZones, zoneOf } from './sprint-pulse.js';

/**
 * @param previousScore the saved score that the new one has replaced, or null for the first Pulse
 * @returns whether the sprint has just moved into the arrhythmia zone
 */
export function startsArrhythmia(
  previousScore: number | null,
  score: number,
  config: PulseConfig,
): boolean {
  if (zoneOf(score, config) !== PulseZones.Arrhythmia) return false;
  return previousScore === null || zoneOf(previousScore, config) !== PulseZones.Arrhythmia;
}
