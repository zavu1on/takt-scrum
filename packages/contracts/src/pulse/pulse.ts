import { z } from 'zod';

/** Zones of the sprint pulse. The names match the color tokens of the design system. */
export const PULSE_ZONES = ['steady', 'skip', 'arrhythmia'] as const;

export const pulseZoneSchema = z.enum(PULSE_ZONES);

export type PulseZone = z.infer<typeof pulseZoneSchema>;

/** Sprint pulse score: a whole number from 0 to 100. */
export const pulseScoreSchema = z.number().int().min(0).max(100);

export type PulseScore = z.infer<typeof pulseScoreSchema>;

/** The server picks the zone, so clients do not repeat the zone borders. */
export const sprintPulseResponseSchema = z.object({
  score: pulseScoreSchema,
  zone: pulseZoneSchema,
});

export type SprintPulseResponse = z.infer<typeof sprintPulseResponseSchema>;
