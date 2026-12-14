import { ACCEPTANCE_CRITERION_MAX } from '@takt/contracts';
import { z } from 'zod';

/** Form schema of the text of a criterion. The limit is the contract one, the messages are i18n keys. */
export const criterionFormSchema = z.object({
  text: z
    .string()
    .refine((value) => value.trim().length > 0, 'issue:criteria.required')
    .refine((value) => value.trim().length <= ACCEPTANCE_CRITERION_MAX, 'issue:criteria.tooLong'),
});

export type CriterionFormValues = z.infer<typeof criterionFormSchema>;
