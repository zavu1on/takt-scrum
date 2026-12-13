import { changeEmailRequestSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The rule comes from the contract, the message is an i18n key. */
export const changeEmailFormSchema = z.object({
  newEmail: z
    .string()
    .refine(
      (value) => changeEmailRequestSchema.shape.newEmail.safeParse(value).success,
      'errors:validation.email',
    ),
});

export type ChangeEmailFormValues = z.infer<typeof changeEmailFormSchema>;
