/** Image processing for profile pictures. */
export abstract class ImageProcessor {
  /**
   * Turns an uploaded image into a square WebP without the metadata of the source file.
   * @param input bytes of a JPEG, PNG or WebP image, detected by content
   * @returns the bytes of the normalized WebP
   * @throws InvalidAvatarImageError when the input is not such an image
   */
  abstract normalizeAvatar(input: Buffer): Promise<Buffer>;
}
