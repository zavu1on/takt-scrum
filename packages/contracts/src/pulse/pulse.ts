import { z } from 'zod';
import { averageConfidenceSchema } from '../check-ins/check-ins.js';

/** Zones of the sprint pulse. The names match the color tokens of the design system. */
export const PULSE_ZONES = ['steady', 'skip', 'arrhythmia'] as const;

export const pulseZoneSchema = z.enum(PULSE_ZONES);

export type PulseZone = z.infer<typeof pulseZoneSchema>;

/** Sprint pulse score: a whole number from 0 to 100. */
export const pulseScoreSchema = z.number().int().min(0).max(100);

export type PulseScore = z.infer<typeof pulseScoreSchema>;

/** Components of the score, in the order of the response. */
export const PULSE_COMPONENTS = ['pace', 'scope', 'flow', 'wip', 'confidence'] as const;

export const pulseComponentKindSchema = z.enum(PULSE_COMPONENTS);

export type PulseComponentKind = z.infer<typeof pulseComponentKindSchema>;

const fractionSchema = z.number().min(0).max(1);

/** `value` and `weight` are null when the component has no data. */
export const pulseComponentSchema = z.object({
  kind: pulseComponentKindSchema,
  value: fractionSchema.nullable(),
  weight: fractionSchema.nullable(),
});

export type PulseComponent = z.infer<typeof pulseComponentSchema>;

/** Unit of a size: story points, or issues in a sprint without estimates. */
export const PULSE_UNITS = ['points', 'issues'] as const;

export const pulseUnitSchema = z.enum(PULSE_UNITS);

export type PulseUnit = z.infer<typeof pulseUnitSchema>;

/** A blocked issue is `blocked` even when it is also stale. */
export const PULSE_ISSUE_STATES = ['blocked', 'stale'] as const;

export const pulseIssueStateSchema = z.enum(PULSE_ISSUE_STATES);

export type PulseIssueState = z.infer<typeof pulseIssueStateSchema>;

const paceReasonSchema = z.object({
  kind: z.literal('pace'),
  unit: pulseUnitSchema,
  lag: fractionSchema,
  size: z.int().min(1),
});

/** `share` is a part of the commitment, so added work can be more than 1. */
const scopeChangeSchema = z.object({ size: z.int().min(0), share: z.number().min(0) });

const scopeReasonSchema = z.object({
  kind: z.literal('scope'),
  unit: pulseUnitSchema,
  added: scopeChangeSchema,
  removed: scopeChangeSchema,
});

const pulseReasonIssueSchema = z.object({
  id: z.uuid(),
  key: z.string(),
  title: z.string(),
  state: pulseIssueStateSchema,
});

export type PulseReasonIssue = z.infer<typeof pulseReasonIssueSchema>;

const flowReasonSchema = z.object({
  kind: z.literal('flow'),
  quietDays: z.int(),
  issues: z.array(pulseReasonIssueSchema).min(1),
});

const wipReasonSchema = z.object({
  kind: z.literal('wip'),
  people: z.int().min(1),
  limit: z.int(),
});

const confidenceReasonSchema = z.object({
  kind: z.literal('confidence'),
  average: averageConfidenceSchema,
});

const participationReasonSchema = z.object({
  kind: z.literal('participation'),
  authors: z.int().min(1),
  participants: z.int().min(1),
  days: z.int().min(1),
});

/** The reasons of the drop, told apart by `kind`. */
export const pulseReasonSchema = z.discriminatedUnion('kind', [
  paceReasonSchema,
  scopeReasonSchema,
  flowReasonSchema,
  wipReasonSchema,
  confidenceReasonSchema,
  participationReasonSchema,
]);

export type PulseReason = z.infer<typeof pulseReasonSchema>;

export const PULSE_REASONS_MAX = 3;

const cardiogramDateSchema = z.iso.date();

/** `score` and `zone` are both null for a day without a snapshot and for a future day. */
export const pulseCardiogramDaySchema = z.union([
  z.object({ date: cardiogramDateSchema, score: pulseScoreSchema, zone: pulseZoneSchema }),
  z.object({ date: cardiogramDateSchema, score: z.null(), zone: z.null() }),
]);

export type PulseCardiogramDay = z.infer<typeof pulseCardiogramDaySchema>;

/** `today` is the current day of the organization, so clients do not read their own clock. */
export const pulseCardiogramSchema = z.object({
  today: z.iso.date(),
  days: z.array(pulseCardiogramDaySchema).min(1),
});

export type PulseCardiogram = z.infer<typeof pulseCardiogramSchema>;

/** The server picks the zone, so clients do not repeat the zone borders. */
export const sprintPulseResponseSchema = z.object({
  score: pulseScoreSchema,
  zone: pulseZoneSchema,
  components: z.array(pulseComponentSchema).length(PULSE_COMPONENTS.length),
  reasons: z.array(pulseReasonSchema).max(PULSE_REASONS_MAX),
  cardiogram: pulseCardiogramSchema,
});

export type SprintPulseResponse = z.infer<typeof sprintPulseResponseSchema>;
