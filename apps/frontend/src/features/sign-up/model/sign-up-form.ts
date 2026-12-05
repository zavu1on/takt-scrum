import {
  NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  emailSchema,
  userNameSchema,
} from '@takt/contracts';
import { z } from 'zod';

/**
 * Form schema. Each rule comes from the contract schemas,
 * and only the messages under the fields are written in Russian.
 */
export const signUpFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, 'Введите имя')
    .refine(
      (value) => userNameSchema.safeParse(value).success,
      `Имя не должно быть длиннее ${NAME_MAX_LENGTH} символов`,
    ),
  email: z
    .string()
    .refine((value) => emailSchema.safeParse(value).success, 'Введите корректный email'),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Пароль должен быть не короче ${PASSWORD_MIN_LENGTH} символов`)
    .max(PASSWORD_MAX_LENGTH, `Пароль должен быть не длиннее ${PASSWORD_MAX_LENGTH} символов`),
});

export type SignUpFormValues = z.infer<typeof signUpFormSchema>;
