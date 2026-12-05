import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 64;
const EMAIL_MAX_LENGTH = 254;

export const emailSchema = z.string().trim().toLowerCase().max(EMAIL_MAX_LENGTH).pipe(z.email());

export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const userNameSchema = z.string().trim().min(1).max(NAME_MAX_LENGTH);

/**
 * IANA time zone name. `Intl.DateTimeFormat` is used instead of `Intl.supportedValuesOf`,
 * because the latter has no `UTC` and no aliases.
 */
export const timezoneSchema = z.string().refine((value) => {
  try {
    Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Unknown time zone');

export const signUpRequestSchema = z.object({
  name: userNameSchema,
  email: emailSchema,
  password: passwordSchema,
  timezone: timezoneSchema,
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

export const signInRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

export const LOCALES = ['ru', 'en'] as const;
export const localeSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof localeSchema>;

export const THEMES = ['system', 'light', 'dark'] as const;
export const themeSchema = z.enum(THEMES);
export type Theme = z.infer<typeof themeSchema>;

export const currentUserResponseSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  name: z.string(),
  emailVerified: z.boolean(),
  avatarUrl: z.string().nullable(),
  timezone: z.string(),
  locale: localeSchema,
  theme: themeSchema,
});
export type CurrentUserResponse = z.infer<typeof currentUserResponseSchema>;

export const AUTH_ERROR_CODES = [
  'INVALID_EMAIL_OR_PASSWORD',
  'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL',
  'TOO_MANY_ATTEMPTS',
  'PASSWORD_TOO_SHORT',
  'PASSWORD_TOO_LONG',
  'INVALID_EMAIL',
  'INVALID_NAME',
] as const;
export const authErrorCodeSchema = z.enum(AUTH_ERROR_CODES);
export type AuthErrorCode = z.infer<typeof authErrorCodeSchema>;

/**
 * Extra user fields for Better Auth. The frontend passes it to `inferAdditionalFields`.
 * It is a plain object, because this package must not import Better Auth.
 */
export const userAdditionalFields = {
  timezone: { type: 'string', required: true, input: true },
  locale: { type: 'string', required: true, input: false, defaultValue: 'ru' },
  theme: { type: 'string', required: true, input: false, defaultValue: 'system' },
} as const;
