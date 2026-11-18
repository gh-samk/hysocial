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

/**
 * thumb/display: längste Seite, nie hochskaliert, WebP; feed: JPEG bis 1500 px für Podcast-Verzeichnisse
 * (Apple nimmt kein WebP). sharp entfernt EXIF/GPS, solange keepMetadata fehlt.
 */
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
  const out = async (variant: "thumb" | "display" | "feed", size: number) => {
    const jpg = variant === "feed";
    const ext = jpg ? "jpg" : "webp";
    const path = join(work, `${variant}.${ext}`);
    const img = sharp(input)
      .rotate()
      .resize({ width: size, height: size, fit: "inside", withoutEnlargement: true });
    const info = await (
      jpg ? img.flatten({ background: "#fff" }).jpeg({ quality: 85 }) : img.webp({ quality: 82 })
    ).toFile(path);
    return {
      variant,
      path,
      ext,
      mime: jpg ? "image/jpeg" : "image/webp",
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
      files: [await out("thumb", 480), await out("display", 1600), await out("feed", 1500)],
    };
  } catch {
    throw new JobError("not_image", true); // Metadaten lesbar, Pixel nicht: kaputte Datei
  }
}
