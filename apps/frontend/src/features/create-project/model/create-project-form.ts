import {
  DEFAULT_SPRINT_LENGTH,
  PROJECT_DESCRIPTION_MAX,
  SPRINT_LENGTHS,
  projectKeySchema,
  projectNameSchema,
} from '@takt/contracts';
import { z } from 'zod';

/** Form schema. Each rule comes from the contract schemas, and the messages are i18n keys. */
export const createProjectFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, 'projects:create.nameRequired')
    .refine((value) => projectNameSchema.safeParse(value).success, 'projects:create.nameLength'),
  // The field explains the format error under the input, so the message stays short.
  key: z
    .string()
    .refine((value) => projectKeySchema.safeParse(value).success, 'projects:key.format'),
  description: z
    .string()
    .refine(
      (value) => value.trim().length <= PROJECT_DESCRIPTION_MAX,
      'projects:create.descriptionMax',
    ),
  defaultSprintDays: z
    .number()
    .refine((value) => (SPRINT_LENGTHS as readonly number[]).includes(value)),
});

export type CreateProjectFormValues = z.infer<typeof createProjectFormSchema>;

export const createProjectDefaultValues: CreateProjectFormValues = {
  name: '',
  key: '',
  description: '',
  defaultSprintDays: DEFAULT_SPRINT_LENGTH,
};
