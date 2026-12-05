import { emailSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The email rule comes from the contract, the messages are in Russian. */
export const signInFormSchema = z.object({
  email: z
    .string()
    .refine((value) => emailSchema.safeParse(value).success, 'Введите корректный email'),
  password: z.string().min(1, 'Введите пароль'),
  rememberMe: z.boolean(),
});

export type SignInFormValues = z.infer<typeof signInFormSchema>;
