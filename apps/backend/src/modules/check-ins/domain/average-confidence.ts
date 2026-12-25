import type { Confidence } from './confidence.js';

/** The mean confidence of a set of check-ins. It is not rounded: the interface rounds it. */
export class AverageConfidence {
  static of(levels: readonly Confidence[]): number | null {
    if (levels.length === 0) return null;
    return levels.reduce((sum, confidence) => sum + confidence.level, 0) / levels.length;
  }
}
