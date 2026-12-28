import { createRetroCardRequestSchema } from '@takt/contracts';
import type { z } from 'zod';

/** The field of a new card. The column is not a field: the form already stands in it. */
export const newCardFormSchema = createRetroCardRequestSchema.pick({ text: true });
export type NewCardFormValues = z.infer<typeof newCardFormSchema>;
