import { createCheckInRequestSchema, type CreateCheckInRequest } from '@takt/contracts';
import { z } from 'zod';

const requiredText = (requiredKey: string) =>
  z
    .string()
    .refine((value) => value.trim().length > 0, requiredKey)
    .refine(
      (value) =>
        value.trim().length === 0 ||
        createCheckInRequestSchema.shape.doneText.safeParse(value).success,
      'checkIns:form.errors.tooLong',
    );

// The contract sets the limit of a text that is also a block reason. Only `blockersText` is under test.
const fitsReason = (blockersText: string) =>
  createCheckInRequestSchema.safeParse({
    doneText: '-',
    planText: '-',
    confidence: 1,
    blockersText,
    linkedIssueIds: ['00000000-0000-0000-0000-000000000000'],
  }).success;

function blockersError(text: string, linked: boolean): string | undefined {
  if (text.trim().length === 0) {
    return linked ? 'checkIns:form.errors.blockersRequired' : undefined;
  }
  if (linked) return fitsReason(text) ? undefined : 'checkIns:form.errors.reasonTooLong';
  return createCheckInRequestSchema.shape.blockersText.safeParse(text).success
    ? undefined
    : 'checkIns:form.errors.tooLong';
}

/** Form schema. Each rule comes from the contract schemas, and the messages are i18n keys. */
export const checkInFormSchema = z
  .object({
    doneText: requiredText('checkIns:form.errors.doneRequired'),
    planText: requiredText('checkIns:form.errors.planRequired'),
    // An empty field means that there are no blockers.
    blockersText: z.string(),
    // The key, title and mark are kept, so a chosen issue stays visible when the list changes.
    // The confirmation takes a newer mark from the board, if the issue is still there.
    linkedIssues: z.array(
      z.object({ id: z.string(), key: z.string(), title: z.string(), blocked: z.boolean() }),
    ),
    // The value of the chosen radio, or an empty string while nothing is chosen.
    confidence: z.string().min(1, 'checkIns:form.errors.confidenceRequired'),
  })
  .superRefine(({ blockersText, linkedIssues }, context) => {
    const message = blockersError(blockersText, linkedIssues.length > 0);
    if (message) context.addIssue({ code: 'custom', path: ['blockersText'], message });
  });

export type CheckInFormValues = z.infer<typeof checkInFormSchema>;

/** An issue chosen in the form. */
export type LinkedIssueValue = CheckInFormValues['linkedIssues'][number];

/** The request of a form that has passed the schema. The server takes no empty blockers. */
export function toCheckInRequest({
  linkedIssues,
  ...values
}: CheckInFormValues): CreateCheckInRequest {
  return createCheckInRequestSchema.parse({
    ...values,
    linkedIssueIds: linkedIssues.map((issue) => issue.id),
    blockersText: values.blockersText.trim() || null,
    confidence: Number(values.confidence),
  });
}
