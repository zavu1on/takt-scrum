import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  emailSchema,
  userNameSchema,
} from '@takt/contracts';
import { z } from 'zod';

/**
 * Form schema. Each rule comes from the contract schemas,
 * and only the messages under the fields are i18n keys.
 */
export const signUpFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, 'errors:validation.nameRequired')
    .refine((value) => userNameSchema.safeParse(value).success, 'errors:validation.nameMax'),
  email: z
    .string()
    .refine((value) => emailSchema.safeParse(value).success, 'errors:validation.email'),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, 'errors:validation.passwordMin')
    .max(PASSWORD_MAX_LENGTH, 'errors:validation.passwordMax'),
});

export type SignUpFormValues = z.infer<typeof signUpFormSchema>;
