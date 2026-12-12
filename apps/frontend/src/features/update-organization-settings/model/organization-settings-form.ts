import { organizationNameSchema, slugSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. Each rule comes from the contract schemas, and the messages are i18n keys. */
export const organizationSettingsFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, 'organizations:create.nameRequired')
    .refine(
      (value) => organizationNameSchema.safeParse(value).success,
      'organizations:create.nameMax',
    ),
  slug: z
    .string()
    .refine((value) => slugSchema.safeParse(value).success, 'organizations:slug.format'),
  timezone: z.string().min(1),
  workingDays: z.array(z.number()).min(1, 'organizations:settings.general.workingDaysRequired'),
  membersCanCreateProjects: z.boolean(),
});

export type OrganizationSettingsFormValues = z.infer<typeof organizationSettingsFormSchema>;
