import { z } from 'zod';
import { storableTextSchema } from '../common/storable-text.js';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 64;
const EMAIL_MAX_LENGTH = 254;

export const emailSchema = z.string().trim().toLowerCase().max(EMAIL_MAX_LENGTH).pipe(z.email());

export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

export const userNameSchema = storableTextSchema.trim().min(1).max(NAME_MAX_LENGTH);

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

export const LOCALES = ['ru', 'en'] as const;
export const localeSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof localeSchema>;

export const signUpRequestSchema = z.object({
  name: userNameSchema,
  email: emailSchema,
  password: passwordSchema,
  timezone: timezoneSchema,
  locale: localeSchema.optional(),
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;

export const signInRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
  rememberMe: z.boolean().optional(),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

export const forgotPasswordRequestSchema = z.object({ email: emailSchema });
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;

export const resetPasswordRequestSchema = z.object({ newPassword: passwordSchema });
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: passwordSchema,
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const changeEmailRequestSchema = z.object({ newEmail: emailSchema });
export type ChangeEmailRequest = z.infer<typeof changeEmailRequestSchema>;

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
  'INVALID_TOKEN',
  'INVALID_PASSWORD',
  'EMAIL_ALREADY_VERIFIED',
  'CREDENTIAL_ACCOUNT_NOT_FOUND',
] as const;
export const authErrorCodeSchema = z.enum(AUTH_ERROR_CODES);
export type AuthErrorCode = z.infer<typeof authErrorCodeSchema>;

export const authProvidersResponseSchema = z.object({ github: z.boolean() });
export type AuthProvidersResponse = z.infer<typeof authProvidersResponseSchema>;

/** OAuth error codes in the `error` query parameter. Better Auth sends them in lower case. */
export const OAUTH_ERROR_CODES = [
  'account_not_linked',
  'signup_disabled',
  'email_not_found',
  'email_not_verified',
  'account_already_linked_to_different_user',
  'unable_to_link_account',
] as const;
export const oauthErrorCodeSchema = z.enum(OAUTH_ERROR_CODES);
export type OAuthErrorCode = z.infer<typeof oauthErrorCodeSchema>;

/**
 * Extra user fields for Better Auth. The frontend passes it to `inferAdditionalFields`.
 * It is a plain object, because this package must not import Better Auth.
 */
export const userAdditionalFields = {
  timezone: { type: 'string', required: true, input: true },
  locale: { type: 'string', required: true, input: true, defaultValue: 'ru' },
  theme: { type: 'string', required: true, input: false, defaultValue: 'system' },
} as const;
