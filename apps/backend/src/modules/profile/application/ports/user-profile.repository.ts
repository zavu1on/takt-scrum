import type { UserProfile } from '../../domain/user-profile.js';

/** Storage of user profiles. */
export abstract class UserProfileRepository {
  /** @returns the profile, or `null` when the user is unknown or deleted */
  abstract findById(id: string): Promise<UserProfile | null>;
  abstract save(profile: UserProfile): Promise<void>;
}
