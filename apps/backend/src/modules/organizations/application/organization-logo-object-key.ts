import type { Logger } from '@nestjs/common';
import type { ObjectStorage } from '../../../storage/application/ports/object-storage.js';
import { ObjectKey } from '../../../storage/domain/object-key.js';

export const ORG_LOGO_CONTENT_TYPE = 'image/webp';
export const ORG_LOGO_SIZE_PX = 256;

/** Storage key of an uploaded logo. The id must be a safe key segment. */
export function organizationLogoObjectKey(logoId: string): ObjectKey {
  return ObjectKey.of(`organization-logos/${logoId}.webp`);
}

/**
 * Deletes the file of a logo that is no longer used. The organization is already saved at this point,
 * so a failure is logged and not thrown: a leftover file is harmless, a failed request is not.
 */
export async function deleteLogoFile(
  storage: ObjectStorage,
  logger: Logger,
  logoId: string | null,
): Promise<void> {
  if (logoId === null) return;
  try {
    await storage.delete(organizationLogoObjectKey(logoId));
  } catch (error) {
    logger.error(
      `Could not delete organization logo ${logoId}`,
      error instanceof Error ? error.stack : String(error),
    );
  }
}
