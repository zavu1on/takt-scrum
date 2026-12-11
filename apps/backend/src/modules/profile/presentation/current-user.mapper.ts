import { type CurrentUserResponse, currentUserResponseSchema } from '@takt/contracts';
import type { UserProfile } from '../domain/user-profile.js';

/**
 * Builds the current-user body, the same shape as `GET /api/me`.
 * @param emailVerified is not part of the profile, so the caller passes it from the session
 */
export function toCurrentUserResponse(
  profile: UserProfile,
  emailVerified: boolean,
): CurrentUserResponse {
  return currentUserResponseSchema.parse({
    id: profile.id,
    email: profile.email,
    name: profile.name.value,
    emailVerified,
    avatarUrl: profile.avatar?.url ?? null,
    timezone: profile.timezone.value,
    locale: profile.locale,
    theme: profile.theme,
  });
}
