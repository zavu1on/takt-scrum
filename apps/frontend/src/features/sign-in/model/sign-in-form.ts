import { emailSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The email rule comes from the contract, the messages are i18n keys. */
export const signInFormSchema = z.object({
  email: z
    .string()
    .refine((value) => emailSchema.safeParse(value).success, 'errors:validation.email'),
  password: z.string().min(1, 'errors:validation.password'),
  rememberMe: z.boolean(),
});

export type SignInFormValues = z.infer<typeof signInFormSchema>;
