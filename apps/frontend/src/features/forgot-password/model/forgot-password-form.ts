import { emailSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The rule comes from the contract, the message is an i18n key. */
export const forgotPasswordFormSchema = z.object({
  email: z
    .string()
    .refine((value) => emailSchema.safeParse(value).success, 'errors:validation.email'),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;
