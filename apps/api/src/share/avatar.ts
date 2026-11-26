import sharp from "sharp";

export const AVATAR_PX = 512;
const FORMATS = new Set(["jpeg", "png", "webp", "gif", "avif", "heif"]); // kein SVG/PDF/TIFF
const MAX_INPUT_PIXELS = 50_000_000;

/** Beliebiges Rasterbild als quadratisches 512-px-WebP (Mitte, ohne EXIF); null, wenn es kein Bild in erlaubtem Format ist. */
export async function squareAvatar(input: Buffer): Promise<Buffer | null> {
  try {
    const src = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS });
    const meta = await src.metadata();
    if (!meta.format || !FORMATS.has(meta.format) || !meta.width || !meta.height) return null;
    return await src
      .rotate()
      .resize(AVATAR_PX, AVATAR_PX, { fit: "cover", position: "centre" })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    return null;
  }
}
