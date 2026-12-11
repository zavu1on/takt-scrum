import { Injectable, Logger } from '@nestjs/common';
import { ObjectStorage } from '../../../../storage/application/ports/object-storage.js';
import { UserProfileNotFoundError } from '../../domain/profile.errors.js';
import type { UserProfile } from '../../domain/user-profile.js';
import { deletePreviousAvatar } from '../avatar-object-key.js';
import { UserProfileRepository } from '../ports/user-profile.repository.js';

export interface RemoveAvatarCommand {
  userId: string;
}

/** Removes the avatar of a user, uploaded or external. */
@Injectable()
export class RemoveAvatarUseCase {
  private readonly logger = new Logger(RemoveAvatarUseCase.name);

  constructor(
    private readonly profiles: UserProfileRepository,
    private readonly storage: ObjectStorage,
  ) {}

  /** @throws UserProfileNotFoundError */
  async execute(command: RemoveAvatarCommand): Promise<UserProfile> {
    const profile = await this.profiles.findById(command.userId);
    if (profile === null) {
      throw new UserProfileNotFoundError(`No profile for ${command.userId}`);
    }

    const change = profile.removeAvatar();
    await this.profiles.save(change.profile);
    await deletePreviousAvatar(this.storage, this.logger, change.previous);
    return change.profile;
  }
}
