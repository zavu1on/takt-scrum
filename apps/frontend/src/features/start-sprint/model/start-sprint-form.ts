import { SPRINT_GOAL_MAX, sprintDateSchema } from '@takt/contracts';
import { z } from 'zod';

const dateField = z
  .string()
  .refine((value) => sprintDateSchema.safeParse(value).success, 'sprints:form.errors.dateRequired');

/** Form schema. The limits come from the contract, and the messages are i18n keys. */
export const startSprintFormSchema = z
  .object({
    goal: z
      .string()
      .refine((value) => value.trim().length > 0, 'sprints:start.dialog.goalRequired')
      .refine(
        (value) => value.trim().length <= SPRINT_GOAL_MAX,
        'sprints:start.dialog.goalTooLong',
      ),
    startDate: dateField,
    endDate: dateField,
  })
  .refine(
    // ISO dates compare as strings. A sprint of one day has the same start and end.
    (values) => values.endDate >= values.startDate,
    { path: ['endDate'], message: 'sprints:form.errors.endBeforeStart' },
  );

export type StartSprintFormValues = z.infer<typeof startSprintFormSchema>;
