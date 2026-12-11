import { AVATAR_SIZE_PX } from '@takt/contracts';
import sharp from 'sharp';
import { ImageProcessor } from '../application/ports/image-processor.js';
import { InvalidAvatarImageError } from '../domain/profile.errors.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
/** Protects against decompression bombs. */
const MAX_INPUT_PIXELS = 40_000_000;

/** `ImageProcessor` on sharp. Sharp drops the metadata of the source unless `withMetadata` is called. */
export class SharpImageProcessor extends ImageProcessor {
  override async normalizeAvatar(input: Buffer): Promise<Buffer> {
    try {
      const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
      const { format } = await image.metadata();
      if (format === undefined || !ALLOWED_FORMATS.has(format)) {
        throw new InvalidAvatarImageError('Avatar must be a JPEG, PNG or WebP image');
      }
      return await image
        .rotate()
        .resize(AVATAR_SIZE_PX, AVATAR_SIZE_PX, { fit: 'cover', position: 'attention' })
        .webp({ quality: 85 })
        .toBuffer();
    } catch (error) {
      if (error instanceof InvalidAvatarImageError) throw error;
      throw new InvalidAvatarImageError('Avatar image cannot be processed');
    }
  }
}
