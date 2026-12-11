import { ImageProcessor } from '../application/ports/image-processor.js';
import { InvalidAvatarImageError } from '../domain/profile.errors.js';

/** Fake of `ImageProcessor`: bytes that start with `FAKE-IMAGE` are valid and come back unchanged. */
export class FakeImageProcessor extends ImageProcessor {
  static readonly VALID_IMAGE = Buffer.from('FAKE-IMAGE');

  override normalizeAvatar(input: Buffer): Promise<Buffer> {
    if (
      !input
        .subarray(0, FakeImageProcessor.VALID_IMAGE.length)
        .equals(FakeImageProcessor.VALID_IMAGE)
    ) {
      return Promise.reject(
        new InvalidAvatarImageError('Avatar must be a JPEG, PNG or WebP image'),
      );
    }
    return Promise.resolve(Buffer.from(input));
  }
}
