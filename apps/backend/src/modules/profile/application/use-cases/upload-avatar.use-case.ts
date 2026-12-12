import { Injectable, Logger } from '@nestjs/common';
import { AVATAR_SIZE_PX } from '@takt/contracts';
import { ObjectStorage } from '../../../../storage/application/ports/object-storage.js';
import { newId } from '../../../../shared/domain/id.js';
import { ImageProcessor } from '../../../../storage/application/ports/image-processor.js';
import { InvalidImageError } from '../../../../storage/domain/invalid-image.error.js';
import { StoredAvatar } from '../../domain/avatar.js';
import { InvalidAvatarImageError, UserProfileNotFoundError } from '../../domain/profile.errors.js';
import type { UserProfile } from '../../domain/user-profile.js';
import {
  AVATAR_CONTENT_TYPE,
  avatarObjectKey,
  deletePreviousAvatar,
} from '../avatar-object-key.js';
import { UserProfileRepository } from '../ports/user-profile.repository.js';

export interface UploadAvatarCommand {
  userId: string;
  file: Buffer;
}

/** Replaces the avatar of a user with an uploaded image. */
@Injectable()
export class UploadAvatarUseCase {
  private readonly logger = new Logger(UploadAvatarUseCase.name);

  constructor(
    private readonly profiles: UserProfileRepository,
    private readonly storage: ObjectStorage,
    private readonly images: ImageProcessor,
  ) {}

  /**
   * Order: normalize, put the new object, save the profile, delete the previous object.
   * A failure before the save leaves the old avatar in place.
   * @throws UserProfileNotFoundError
   * @throws InvalidAvatarImageError
   */
  async execute(command: UploadAvatarCommand): Promise<UserProfile> {
    const profile = await this.profiles.findById(command.userId);
    if (profile === null) {
      throw new UserProfileNotFoundError(`No profile for ${command.userId}`);
    }

    const image = await this.images
      .normalizeSquareImage(command.file, AVATAR_SIZE_PX)
      .catch((error: unknown) => {
        if (error instanceof InvalidImageError) {
          throw new InvalidAvatarImageError('Avatar must be a JPEG, PNG or WebP image');
        }
        throw error;
      });
    const avatar = new StoredAvatar(newId());
    await this.storage.put(avatarObjectKey(avatar.avatarId), image, AVATAR_CONTENT_TYPE);

    const change = profile.replaceAvatar(avatar);
    await this.profiles.save(change.profile);
    await deletePreviousAvatar(this.storage, this.logger, change.previous);
    return change.profile;
  }
}
