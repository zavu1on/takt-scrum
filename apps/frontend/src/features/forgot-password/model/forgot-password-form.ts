import { emailSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The rule comes from the contract, the message is in Russian. */
export const forgotPasswordFormSchema = z.object({
  email: z
    .string()
    .refine((value) => emailSchema.safeParse(value).success, 'Введите корректный email'),
});

export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordFormSchema>;
