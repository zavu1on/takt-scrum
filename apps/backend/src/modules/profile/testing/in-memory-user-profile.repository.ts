import { UserProfileRepository } from '../application/ports/user-profile.repository.js';
import type { UserProfile } from '../domain/user-profile.js';

/** Fake of the repository port for unit tests. */
export class InMemoryUserProfileRepository extends UserProfileRepository {
  private readonly profiles = new Map<string, UserProfile>();

  findById(id: string): Promise<UserProfile | null> {
    const profile = this.profiles.get(id);
    return Promise.resolve(profile === undefined || profile.deletedAt !== null ? null : profile);
  }

  /** Reads a profile whatever its state, so a test can see a deleted one. */
  stored(id: string): UserProfile | undefined {
    return this.profiles.get(id);
  }

  save(profile: UserProfile): Promise<void> {
    this.profiles.set(profile.id, profile);
    return Promise.resolve();
  }
}
