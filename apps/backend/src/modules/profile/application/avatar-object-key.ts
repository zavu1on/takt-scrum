import type { Logger } from '@nestjs/common';
import type { ObjectStorage } from '../../../storage/application/ports/object-storage.js';
import { ObjectKey } from '../../../storage/domain/object-key.js';
import type { StoredAvatar } from '../domain/avatar.js';

export const AVATAR_CONTENT_TYPE = 'image/webp';

/** Storage key of an uploaded avatar. The id must be a safe key segment. */
export function avatarObjectKey(avatarId: string): ObjectKey {
  return ObjectKey.of(`avatars/${avatarId}.webp`);
}

/**
 * Deletes the file of a replaced avatar. The profile is already saved at this point,
 * so a failure is logged and not thrown: a leftover file is harmless, a failed request is not.
 */
export async function deletePreviousAvatar(
  storage: ObjectStorage,
  logger: Logger,
  previous: StoredAvatar | null,
): Promise<void> {
  if (previous === null) return;
  try {
    await storage.delete(avatarObjectKey(previous.avatarId));
  } catch (error) {
    logger.error(
      `Could not delete avatar ${previous.avatarId}`,
      error instanceof Error ? error.stack : String(error),
    );
  }
}
