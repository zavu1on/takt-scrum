import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { InvalidImageError } from '../domain/invalid-image.error.js';
import { SharpImageProcessor } from './sharp-image-processor.js';

const processor = new SharpImageProcessor();

function image(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: '#4f3fe6' } });
}

describe('SharpImageProcessor.normalizeSquareImage', () => {
  it('turns a PNG of 800x600 into a 256x256 WebP', async () => {
    const png = await image(800, 600).png().toBuffer();

    const result = await sharp(await processor.normalizeSquareImage(png, 256)).metadata();

    expect(result).toMatchObject({ format: 'webp', width: 256, height: 256 });
  });

  it('resizes to the requested side', async () => {
    const png = await image(800, 600).png().toBuffer();

    const result = await sharp(await processor.normalizeSquareImage(png, 128)).metadata();

    expect(result).toMatchObject({ format: 'webp', width: 128, height: 128 });
  });

  it('accepts JPEG and WebP input', async () => {
    for (const input of [
      await image(300, 300).jpeg().toBuffer(),
      await image(300, 300).webp().toBuffer(),
    ]) {
      const result = await sharp(await processor.normalizeSquareImage(input, 256)).metadata();

      expect(result).toMatchObject({ format: 'webp', width: 256, height: 256 });
    }
  });

  it('drops the EXIF data of a JPEG, including the GPS position', async () => {
    const jpeg = await image(400, 400)
      .withExif({ IFD0: { Copyright: 'someone' }, IFD3: { GPSLatitudeRef: 'N' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(jpeg).metadata()).exif).toBeDefined();

    const result = await sharp(await processor.normalizeSquareImage(jpeg, 256)).metadata();

    expect(result.exif).toBeUndefined();
  });

  it('applies the EXIF orientation before it crops', async () => {
    // 400x200 with orientation 6 displays as 200x400, whose top half is blue (the raw left half) and bottom half red.
    const raw = await sharp({
      create: { width: 400, height: 200, channels: 3, background: '#0000ff' },
    })
      .composite([
        {
          input: { create: { width: 200, height: 200, channels: 3, background: '#ff0000' } },
          left: 200,
          top: 0,
        },
      ])
      .jpeg({ quality: 100 })
      .withMetadata({ orientation: 6 })
      .toBuffer();

    const { data, info } = await sharp(await processor.normalizeSquareImage(raw, 256))
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pixel = (x: number, y: number) => [
      ...data.subarray((y * info.width + x) * info.channels).subarray(0, 3),
    ];

    expect(pixel(128, 10)[2]).toBeGreaterThan(200);
    expect(pixel(128, 245)[0]).toBeGreaterThan(200);
  });

  it('rejects a GIF', async () => {
    const gif = await image(50, 50).gif().toBuffer();

    await expect(processor.normalizeSquareImage(gif, 256)).rejects.toBeInstanceOf(
      InvalidImageError,
    );
  });

  it('rejects a text file, whatever its name says', async () => {
    await expect(
      processor.normalizeSquareImage(Buffer.from('photo.png, really text'), 256),
    ).rejects.toBeInstanceOf(InvalidImageError);
  });

  it('rejects an image with more than 40 million pixels', async () => {
    const huge = await sharp({
      create: { width: 8000, height: 5001, channels: 3, background: '#000000' },
    })
      .png({ compressionLevel: 9 })
      .toBuffer();

    await expect(processor.normalizeSquareImage(huge, 256)).rejects.toBeInstanceOf(
      InvalidImageError,
    );
  });
});
