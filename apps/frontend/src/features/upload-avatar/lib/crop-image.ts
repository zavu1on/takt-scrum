import { AVATAR_SIZE_PX } from '@takt/contracts';

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Side of the square the server receives. It is twice the stored size, so the server scales down and stays sharp. */
const OUTPUT_PX = AVATAR_SIZE_PX * 2;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image), { once: true });
    image.addEventListener('error', () => reject(new Error('The image could not be loaded')), {
      once: true,
    });
    image.src = src;
  });
}

/**
 * Draws the chosen area of the image on a square canvas and returns it as WebP.
 * Without an area, the biggest centred square of the image is used.
 */
export async function cropImage(src: string, area: CropArea | null): Promise<Blob> {
  const image = await loadImage(src);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  const source = area ?? {
    x: (image.naturalWidth - side) / 2,
    y: (image.naturalHeight - side) / 2,
    width: side,
    height: side,
  };

  const canvas = document.createElement('canvas');
  canvas.width = OUTPUT_PX;
  canvas.height = OUTPUT_PX;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available');
  context.drawImage(
    image,
    source.x,
    source.y,
    source.width,
    source.height,
    0,
    0,
    OUTPUT_PX,
    OUTPUT_PX,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded'))),
      'image/webp',
      0.9,
    );
  });
}
