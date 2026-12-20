// Shrinks a phone photo to something a parent's phone loads at once:
// long edge 1280 px, WebP (JPEG where the browser can't write WebP).
// Runs in the browser in roughly 50 to 150 ms for a 12 MP photo.

export const PHOTO_EDGE = 1280;
const WEBP_QUALITY = 0.72;
const JPEG_QUALITY = 0.74;
/** Server limit is 600 KB. Aim well under it. */
const TARGET_BYTES = 400 * 1024;

export type Shrunk = { blob: Blob; width: number; height: number };

/** Width and height that fit `edge` on the long side, never upscaled. */
export function fit(width: number, height: number, edge: number) {
  const scale = Math.min(1, edge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined")
    return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

async function toBlob(
  canvas: AnyCanvas,
  type: string,
  quality: number,
): Promise<Blob | null> {
  if ("convertToBlob" in canvas) {
    try {
      return await canvas.convertToBlob({ type, quality });
    } catch {
      return null;
    }
  }
  return new Promise((done) => canvas.toBlob(done, type, quality));
}

/**
 * Encodes a drawn canvas. WebP first; browsers that can't write WebP hand
 * back a PNG instead, and then we use JPEG.
 */
export async function encode(canvas: AnyCanvas): Promise<Blob> {
  for (const [type, quality] of [
    ["image/webp", WEBP_QUALITY],
    ["image/jpeg", JPEG_QUALITY],
    ["image/webp", 0.5],
    ["image/jpeg", 0.55],
  ] as const) {
    const blob = await toBlob(canvas, type, quality);
    if (blob && blob.type === type && blob.size <= TARGET_BYTES) return blob;
  }
  const last = await toBlob(canvas, "image/jpeg", 0.4);
  if (!last) throw new Error("This phone couldn't save the photo.");
  return last;
}

/** Draws any image source into a canvas of the given size. */
export function draw(
  source: CanvasImageSource,
  width: number,
  height: number,
): AnyCanvas {
  const canvas = makeCanvas(width, height);
  const g = canvas.getContext("2d") as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!g) throw new Error("This phone couldn't draw the photo.");
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(source, 0, 0, width, height);
  return canvas;
}

/** A photo straight from the camera or gallery, made small. */
export async function shrinkPhoto(file: Blob): Promise<Shrunk> {
  let bitmap: ImageBitmap;
  try {
    // "from-image" turns the photo the right way up from its EXIF tag.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Couldn't open that photo. Try taking it again.");
  }
  try {
    const size = fit(bitmap.width, bitmap.height, PHOTO_EDGE);
    const blob = await encode(draw(bitmap, size.width, size.height));
    // Already a small WebP or JPEG? Keep whichever is smaller.
    const reusable =
      (file.type === "image/webp" || file.type === "image/jpeg") &&
      bitmap.width === size.width &&
      bitmap.height === size.height &&
      file.size < blob.size;
    return { blob: reusable ? file : blob, ...size };
  } finally {
    bitmap.close();
  }
}
