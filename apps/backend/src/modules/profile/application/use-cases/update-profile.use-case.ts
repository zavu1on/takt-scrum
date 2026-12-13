import { Injectable } from '@nestjs/common';
import type { Locales, Themes } from '../../domain/preferences.js';
import { UserProfileNotFoundError } from '../../domain/profile.errors.js';
import type { UserProfile } from '../../domain/user-profile.js';
import { UserProfileRepository } from '../ports/user-profile.repository.js';

export interface UpdateProfileCommand {
  userId: string;
  name?: string;
  timezone?: string;
  locale?: Locales;
  theme?: Themes;
}

/** Changes any subset of name, time zone, locale and theme. */
@Injectable()
export class UpdateProfileUseCase {
  constructor(private readonly profiles: UserProfileRepository) {}

  /**
   * @returns the saved profile
   * @throws UserProfileNotFoundError
   * @throws InvalidDisplayNameError
   * @throws InvalidTimeZoneError
   */
  async execute(command: UpdateProfileCommand): Promise<UserProfile> {
    let profile = await this.profiles.findById(command.userId);
    if (profile === null) throw new UserProfileNotFoundError(`No profile for ${command.userId}`);

    if (command.name !== undefined) profile = profile.rename(command.name);
    if (command.timezone !== undefined) profile = profile.changeTimeZone(command.timezone);
    if (command.locale !== undefined) profile = profile.changeLocale(command.locale);
    if (command.theme !== undefined) profile = profile.changeTheme(command.theme);

    await this.profiles.save(profile);
    return profile;
  }
}
