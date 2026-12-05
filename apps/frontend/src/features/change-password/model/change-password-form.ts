import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  changePasswordRequestSchema,
} from '@takt/contracts';
import { z } from 'zod';

const { currentPassword, newPassword } = changePasswordRequestSchema.shape;

/** Form schema. The rules come from the contract, the messages are in Russian. */
export const changePasswordFormSchema = z.object({
  currentPassword: z
    .string()
    .refine((value) => currentPassword.safeParse(value).success, 'Введите текущий пароль'),
  newPassword: z
    .string()
    .refine(
      (value) => value.length >= PASSWORD_MIN_LENGTH,
      `Пароль должен быть не короче ${PASSWORD_MIN_LENGTH} символов`,
    )
    .refine(
      (value) => value.length <= PASSWORD_MAX_LENGTH,
      `Пароль должен быть не длиннее ${PASSWORD_MAX_LENGTH} символов`,
    )
    .refine((value) => newPassword.safeParse(value).success, 'Введите корректный пароль'),
});

export type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;
