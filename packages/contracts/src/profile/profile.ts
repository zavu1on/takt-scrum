import { z } from 'zod';
import {
  PASSWORD_MAX_LENGTH,
  emailSchema,
  localeSchema,
  themeSchema,
  timezoneSchema,
  userNameSchema,
} from '../auth/auth.js';

/** Body of the profile update. Email and avatar are not changed by this request. */
export const updateProfileRequestSchema = z
  .strictObject({
    name: userNameSchema.optional(),
    timezone: timezoneSchema.optional(),
    locale: localeSchema.optional(),
    theme: themeSchema.optional(),
  })
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: 'At least one field is required',
  });
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;

/** Body of the account deletion. The user confirms with the password or, without one, with the email. */
export const deleteAccountRequestSchema = z
  .strictObject({
    password: z.string().min(1).max(PASSWORD_MAX_LENGTH).optional(),
    email: emailSchema.optional(),
  })
  .refine(
    (value) => [value.password, value.email].filter((field) => field !== undefined).length === 1,
    {
      message: 'Exactly one of password and email is required',
    },
  );
export type DeleteAccountRequest = z.infer<typeof deleteAccountRequestSchema>;

export const PROFILE_ERROR_CODES = [
  'AVATAR_TOO_LARGE',
  'AVATAR_INVALID_IMAGE',
  'DELETION_PASSWORD_INVALID',
  'DELETION_EMAIL_MISMATCH',
  'DELETION_REAUTH_REQUIRED',
  'DELETION_SOLE_OWNER',
] as const;
export const profileErrorCodeSchema = z.enum(PROFILE_ERROR_CODES);
export type ProfileErrorCode = z.infer<typeof profileErrorCodeSchema>;

/** The `details` of a `DELETION_SOLE_OWNER` error: organizations that block the deletion. */
export const deletionSoleOwnerDetailsSchema = z.object({
  organizations: z.array(z.object({ name: z.string(), slug: z.string() })),
});
export type DeletionSoleOwnerDetails = z.infer<typeof deletionSoleOwnerDetailsSchema>;

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const AVATAR_SIZE_PX = 256;
