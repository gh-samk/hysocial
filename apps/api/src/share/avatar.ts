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

export const COVER_MAX_PX = 2000; // Apple verlangt mindestens 1400 px; kleiner als dessen Obergrenze 3000, damit das Cover ins Archiv-Manifest passt

/** Beliebiges Rasterbild als quadratisches JPEG (Mitte, ohne EXIF, höchstens 2000 px, nie hochskaliert); null, wenn es kein Bild in erlaubtem Format ist. */
export async function podcastCover(input: Buffer): Promise<{ data: Buffer; px: number } | null> {
  try {
    const src = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS });
    const meta = await src.metadata();
    if (!meta.format || !FORMATS.has(meta.format) || !meta.width || !meta.height) return null;
    const px = Math.min(meta.width, meta.height, COVER_MAX_PX); // meta ohne EXIF-Drehung: bei 90°-Drehung vertauschte Seiten ändern min() nicht
    const data = await src
      .rotate()
      .resize(px, px, { fit: "cover", position: "centre" })
      .flatten({ background: "#fff" }) // JPEG kennt keine Transparenz
      .jpeg({ quality: 82 })
      .toBuffer();
    return { data, px };
  } catch {
    return null;
  }
}
