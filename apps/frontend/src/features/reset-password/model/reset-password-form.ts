import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The limits come from the contract, the messages are i18n keys. */
export const resetPasswordFormSchema = z.object({
  newPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH, 'errors:validation.passwordMin')
    .max(PASSWORD_MAX_LENGTH, 'errors:validation.passwordMax'),
});

export type ResetPasswordFormValues = z.infer<typeof resetPasswordFormSchema>;
