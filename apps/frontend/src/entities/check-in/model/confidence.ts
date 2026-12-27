import type { CheckInConfidence } from '@takt/contracts';

/** The emoji of each level of the confidence in the sprint. */
export const CONFIDENCE_EMOJI: Record<CheckInConfidence, string> = {
  1: '😣',
  2: '😕',
  3: '😐',
  4: '🙂',
  5: '😄',
};
