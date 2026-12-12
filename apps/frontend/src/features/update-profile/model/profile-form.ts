import { userNameSchema } from '@takt/contracts';
import { z } from 'zod';

/** Form schema. The name rule comes from the contract, the messages are i18n keys. */
export const profileFormSchema = z.object({
  name: z
    .string()
    .refine((value) => value.trim().length > 0, 'errors:validation.nameRequired')
    .refine((value) => userNameSchema.safeParse(value).success, 'errors:validation.nameMax'),
  timezone: z.string().min(1),
});

export type ProfileFormValues = z.infer<typeof profileFormSchema>;
