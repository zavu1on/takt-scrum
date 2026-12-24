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

/** Form schema. Each rule comes from the contract schemas, and the messages are i18n keys. */
export const checkInFormSchema = z.object({
  doneText: requiredText('checkIns:form.errors.doneRequired'),
  planText: requiredText('checkIns:form.errors.planRequired'),
  // An empty field means that there are no blockers.
  blockersText: z
    .string()
    .refine(
      (value) =>
        value.trim().length === 0 ||
        createCheckInRequestSchema.shape.blockersText.safeParse(value).success,
      'checkIns:form.errors.tooLong',
    ),
  // The value of the chosen radio, or an empty string while nothing is chosen.
  confidence: z.string().min(1, 'checkIns:form.errors.confidenceRequired'),
});

export type CheckInFormValues = z.infer<typeof checkInFormSchema>;

/** The request of a form that has passed the schema. The server takes no empty blockers. */
export function toCheckInRequest(values: CheckInFormValues): CreateCheckInRequest {
  return createCheckInRequestSchema.parse({
    ...values,
    blockersText: values.blockersText.trim() || null,
    confidence: Number(values.confidence),
  });
}
