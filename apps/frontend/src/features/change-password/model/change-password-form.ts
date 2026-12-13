import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  changePasswordRequestSchema,
} from '@takt/contracts';
import { z } from 'zod';

const { currentPassword, newPassword } = changePasswordRequestSchema.shape;

/** Form schema. The rules come from the contract, the messages are i18n keys. */
export const changePasswordFormSchema = z.object({
  currentPassword: z
    .string()
    .refine(
      (value) => currentPassword.safeParse(value).success,
      'errors:validation.currentPassword',
    ),
  newPassword: z
    .string()
    .refine((value) => value.length >= PASSWORD_MIN_LENGTH, 'errors:validation.passwordMin')
    .refine((value) => value.length <= PASSWORD_MAX_LENGTH, 'errors:validation.passwordMax')
    .refine((value) => newPassword.safeParse(value).success, 'errors:validation.passwordInvalid'),
});

export type ChangePasswordFormValues = z.infer<typeof changePasswordFormSchema>;
