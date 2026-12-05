import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The limits come from the contract, the messages are in Russian. */
export const resetPasswordFormSchema = z.object({
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Пароль должен быть не короче ${PASSWORD_MIN_LENGTH} символов`)
    .max(PASSWORD_MAX_LENGTH, `Пароль должен быть не длиннее ${PASSWORD_MAX_LENGTH} символов`),
});

export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;
