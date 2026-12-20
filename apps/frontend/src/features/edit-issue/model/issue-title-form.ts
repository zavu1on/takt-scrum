import { ISSUE_TITLE_MAX } from '@takt/contracts';
import { z } from 'zod';

/** Form schema of the title. The rule is the contract one, and the messages are i18n keys. */
export const issueTitleFormSchema = z.object({
  title: z
    .string()
    .refine((value) => value.trim().length > 0, 'issue:title.required')
    .refine((value) => value.trim().length <= ISSUE_TITLE_MAX, 'issue:title.tooLong'),
});

export type IssueTitleFormValues = z.infer<typeof issueTitleFormSchema>;
