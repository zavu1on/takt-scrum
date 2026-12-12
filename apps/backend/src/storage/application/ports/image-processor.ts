/** Image processing for pictures that users upload. */
export abstract class ImageProcessor {
  /**
   * Turns an uploaded image into a square WebP without the metadata of the source file.
   * @param input bytes of a JPEG, PNG or WebP image, detected by content
   * @param sizePx the side of the result in pixels
   * @returns the bytes of the normalized WebP
   * @throws InvalidImageError when the input is not such an image
   */
  abstract normalizeSquareImage(input: Buffer, sizePx: number): Promise<Buffer>;
}
