import { sprintDateSchema, sprintNameSchema } from '@takt/contracts';
import { z } from 'zod';

const dateField = z
  .string()
  .refine((value) => sprintDateSchema.safeParse(value).success, 'sprints:form.errors.dateRequired');

/** Form schema. Each rule comes from the contract schemas, and the messages are i18n keys. */
export const createSprintFormSchema = z
  .object({
    name: z
      .string()
      .refine((value) => value.trim().length > 0, 'sprints:form.errors.nameRequired')
      .refine(
        (value) => value.trim().length === 0 || sprintNameSchema.safeParse(value).success,
        'sprints:form.errors.nameTooLong',
      ),
    startDate: dateField,
    endDate: dateField,
  })
  .refine(
    // ISO dates compare as strings. A sprint of one day has the same start and end.
    (values) => values.endDate >= values.startDate,
    { path: ['endDate'], message: 'sprints:form.errors.endBeforeStart' },
  );

export type CreateSprintFormValues = z.infer<typeof createSprintFormSchema>;
