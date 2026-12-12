import { organizationNameSchema, slugSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. Each rule comes from the contract schemas, and the messages are i18n keys. */
export const createOrganizationFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, 'organizations:create.nameRequired')
    .refine(
      (value) => organizationNameSchema.safeParse(value).success,
      'organizations:create.nameMax',
    ),
  // The field itself explains the format error under the input, so the message stays short.
  slug: z
    .string()
    .refine((value) => slugSchema.safeParse(value).success, 'organizations:slug.format'),
});

export type CreateOrganizationFormValues = z.infer<typeof createOrganizationFormSchema>;
