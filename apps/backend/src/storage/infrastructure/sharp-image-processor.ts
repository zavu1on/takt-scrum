import sharp from 'sharp';
import { ImageProcessor } from '../application/ports/image-processor.js';
import { InvalidImageError } from '../domain/invalid-image.error.js';

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
/** Protects against decompression bombs. */
const MAX_INPUT_PIXELS = 40_000_000;

/** `ImageProcessor` on sharp. Sharp drops the metadata of the source unless `withMetadata` is called. */
export class SharpImageProcessor extends ImageProcessor {
  override async normalizeSquareImage(input: Buffer, sizePx: number): Promise<Buffer> {
    try {
      const image = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: 'error' });
      const { format } = await image.metadata();
      if (format === undefined || !ALLOWED_FORMATS.has(format)) {
        throw new InvalidImageError('Image must be a JPEG, PNG or WebP image');
      }
      return await image
        .rotate()
        .resize(sizePx, sizePx, { fit: 'cover', position: 'attention' })
        .webp({ quality: 85 })
        .toBuffer();
    } catch (error) {
      if (error instanceof InvalidImageError) throw error;
      throw new InvalidImageError('Image cannot be processed');
    }
  }
}
