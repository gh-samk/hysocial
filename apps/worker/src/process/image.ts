import { join } from "node:path";
import sharp from "sharp";
import { JobError } from "../errors.ts";
import type { Processed } from "./types.ts";

const FORMATS: Record<string, string> = {
  jpeg: "jpg",
  png: "png",
  webp: "webp",
  gif: "gif",
  avif: "avif",
  heif: "heic",
  tiff: "tif",
};

const MIME: Record<string, string> = { jpg: "image/jpeg", tif: "image/tiff", heic: "image/heic" };

/** thumb/display: längste Seite, nie hochskaliert; sharp entfernt EXIF/GPS, solange keepMetadata fehlt. */
export async function processImage(input: string, work: string): Promise<Processed> {
  let meta;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new JobError("not_image", true);
  }
  const ext = FORMATS[meta.format ?? ""];
  if (!ext || !meta.width || !meta.height) throw new JobError("not_image", true); // z. B. SVG/PDF
  const flipped = (meta.orientation ?? 1) >= 5;
  const out = async (variant: "thumb" | "display", size: number) => {
    const path = join(work, `${variant}.webp`);
    const info = await sharp(input)
      .rotate()
      .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(path);
    return {
      variant,
      path,
      ext: "webp",
      mime: "image/webp",
      width: info.width,
      height: info.height,
    };
  };
  try {
    return {
      width: flipped ? (meta.pageHeight ?? meta.height) : meta.width,
      height: flipped ? meta.width : (meta.pageHeight ?? meta.height),
      durationMs: null,
      original: { ext, mime: MIME[ext] ?? `image/${ext}` },
      files: [await out("thumb", 480), await out("display", 1600)],
    };
  } catch {
    throw new JobError("not_image", true); // Metadaten lesbar, Pixel nicht: kaputte Datei
  }
}
