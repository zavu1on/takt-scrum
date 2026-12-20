import { BLOCK_REASON_MAX } from '@takt/contracts';
import { z } from 'zod';

/** Form schema of the block form. The reason rules are the contract ones, the messages are i18n keys. */
export const blockIssueFormSchema = z.object({
  reason: z
    .string()
    .refine((value) => value.trim().length > 0, 'issue:blocker.reasonRequired')
    .refine((value) => value.trim().length <= BLOCK_REASON_MAX, 'issue:blocker.reasonTooLong'),
  blockingIssueId: z.string().nullable(),
});

export type BlockIssueFormValues = z.infer<typeof blockIssueFormSchema>;
