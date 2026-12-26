import type { PulseZone } from '@takt/contracts';
import type { CSSProperties } from 'react';

// The heart beats faster in a worse zone. Every zone stops after 4.8 s, inside the 5 s of
// WCAG 2.2.2. The sweep of the line takes two beats.
const BEATS: Record<PulseZone, { seconds: number; count: number }> = {
  steady: { seconds: 1.2, count: 4 },
  skip: { seconds: 0.8, count: 6 },
  arrhythmia: { seconds: 0.48, count: 10 },
};

/** The time and the number of beats of the heart. */
export function beatMotion(zone: PulseZone): CSSProperties {
  const { seconds, count } = BEATS[zone];
  return { animationDuration: `${seconds}s`, animationIterationCount: count };
}

/** The time and the number of runs of the light along the line of the cardiogram. */
export function sweepMotion(zone: PulseZone): CSSProperties {
  const { seconds, count } = BEATS[zone];
  return { animationDuration: `${seconds * 2}s`, animationIterationCount: count / 2 };
}
