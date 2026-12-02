import { z } from 'zod';

// Matches the HealthCheckResult shape returned by @nestjs/terminus.
const healthIndicatorResultSchema = z.record(
  z.string(),
  z.looseObject({ status: z.enum(['up', 'down', 'degraded']) }),
);

export const healthResponseSchema = z.object({
  status: z.enum(['ok', 'error', 'degraded', 'shutting_down']),
  info: healthIndicatorResultSchema.optional(),
  error: healthIndicatorResultSchema.optional(),
  details: healthIndicatorResultSchema,
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
