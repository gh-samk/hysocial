import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { and, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import { media, mediaFile, type Db } from "@hysocial/db";
import { storageKey, type Storage } from "@hysocial/storage";
import { FFMPEG_BASE, run } from "../../../worker/src/ffmpeg.ts";

type Media = typeof media.$inferSelect;
export type PosterType = "video" | "reel";

export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]); // kein GIF/SVG/AVIF/TIFF
const MAX_INPUT_PIXELS = 50_000_000;
const RATIO_TOLERANCE = 0.02;

// poster wie beim Worker (JPEG, 1280 px lange Seite), thumb wie bei Bildern (WebP) in Listen- und Kartengröße.
const SPEC = {
  video: { w: 1280, h: 720, thumbW: 480, thumbH: 270, minWidth: 640 },
  reel: { w: 720, h: 1280, thumbW: 270, thumbH: 480, minWidth: 360 },
} as const;

export type Rendered = {
  poster: Buffer;
  thumb: Buffer;
  /** Das Bild hatte ein anderes Seitenverhältnis als das Ziel und wurde mittig zugeschnitten (nie gestreckt). */
  ratioMismatch: boolean;
};

/**
 * Erlaubt: JPEG, PNG, WebP (Format aus den Bytes, nie aus Header oder Endung). `strict` prüft die Mindestbreite
 * (Upload); der Import und der Videobild-Weg lassen kleine Bilder zu. Zuschnitt `cover`, mittig, ohne EXIF.
 */
export async function renderPoster(
  input: Buffer,
  type: PosterType,
  strict = true,
): Promise<Rendered | "bad_format" | "too_small"> {
  const spec = SPEC[type];
  try {
    const src = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS });
    const meta = await src.metadata();
    if (!meta.format || !FORMATS.has(meta.format) || !meta.width || !meta.height)
      return "bad_format";
    const flipped = (meta.orientation ?? 1) >= 5;
    const [w, h] = flipped ? [meta.height, meta.width] : [meta.width, meta.height];
    if (strict && w < spec.minWidth) return "too_small";
    const cover = (width: number, height: number) =>
      sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .resize(width, height, { fit: "cover", position: "centre" })
        .flatten({ background: "#fff" });
    return {
      poster: await cover(spec.w, spec.h).jpeg({ quality: 85 }).toBuffer(),
      thumb: await cover(spec.thumbW, spec.thumbH).webp({ quality: 82 }).toBuffer(),
      ratioMismatch: Math.abs(w / h / (spec.w / spec.h) - 1) > RATIO_TOLERANCE,
    };
  } catch {
    return "bad_format"; // Metadaten lesbar, Pixel nicht: kaputte Datei
  }
}

const put = async (storage: Storage, key: string, data: Buffer) => {
  await storage.delete(key); // put überschreibt nie
  await storage.put(key, Readable.from(data), data.length);
};

/** Die zwei media_file-Zeilen (poster, thumb) zu einem gerenderten Bild; Schlüssel wie beim Worker. */
export function posterRows(m: Pick<Media, "id" | "ownerId">, r: Rendered, type: PosterType) {
  const spec = SPEC[type];
  const row = (variant: "poster" | "thumb", ext: string, mime: string, data: Buffer) => ({
    id: randomUUID(),
    ownerId: m.ownerId,
    mediaId: m.id,
    variant,
    storageKey: storageKey(m.id, variant, ext),
    mime,
    sizeBytes: data.length,
    width: variant === "poster" ? spec.w : spec.thumbW,
    height: variant === "poster" ? spec.h : spec.thumbH,
  });
  return [
    row("poster", "jpg", "image/jpeg", r.poster),
    row("thumb", "webp", "image/webp", r.thumb),
  ] as const;
}

/** Legt die Dateien zu posterRows ab (vorhandene Schlüssel werden vorher gelöscht). */
export async function putPosterFiles(
  storage: Storage,
  rows: ReturnType<typeof posterRows>,
  r: Rendered,
) {
  await put(storage, rows[0].storageKey, r.poster);
  await put(storage, rows[1].storageKey, r.thumb);
}

/** Ersetzt poster und thumb durch das eigene Bild (alte Dateien und Zeilen weg) und setzt posterSource auf custom. */
export async function setCustomPoster(
  db: Db,
  storage: Storage,
  m: Media,
  r: Rendered,
  type: PosterType,
) {
  const rows = posterRows(m, r, type);
  await putPosterFiles(storage, rows, r);
  db.transaction((tx) => {
    tx.delete(mediaFile)
      .where(and(eq(mediaFile.mediaId, m.id), inArray(mediaFile.variant, ["poster", "thumb"])))
      .run();
    tx.insert(mediaFile)
      .values([...rows])
      .run();
    tx.update(media)
      .set({ posterSource: "custom", updatedAt: new Date() })
      .where(eq(media.id, m.id))
      .run();
  });
}

/** Die fertige web-Variante als lokale Datei (ffmpeg liest keinen Storage); null, wenn sie fehlt. */
async function withWebFile<T>(
  db: Db,
  storage: Storage,
  workDir: string,
  m: Media,
  fn: (
    input: string,
    dir: string,
    web: { width: number | null; height: number | null },
  ) => Promise<T>,
): Promise<T | null> {
  const web = db
    .select()
    .from(mediaFile)
    .where(and(eq(mediaFile.mediaId, m.id), eq(mediaFile.variant, "web")))
    .get();
  const got = web && (await storage.get(web.storageKey));
  if (!web || !got) return null;
  await mkdir(workDir, { recursive: true });
  const dir = await mkdtemp(join(workDir, "poster-"));
  try {
    const input = join(dir, "web.mp4");
    await pipeline(got.stream, createWriteStream(input, { mode: 0o600 }));
    return await fn(input, dir, web);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Ein Bild bei `seconds` aus dem Video, als JPEG-Bytes; null, wenn die web-Variante fehlt. Wirft bei ffmpeg-Fehlern. */
export const extractFrame = (
  db: Db,
  storage: Storage,
  workDir: string,
  m: Media,
  seconds: number,
) =>
  withWebFile(db, storage, workDir, m, async (input, dir) => {
    const out = join(dir, "frame.jpg");
    await run(
      "ffmpeg",
      [
        ...FFMPEG_BASE,
        "-ss",
        seconds.toFixed(3),
        "-i",
        input,
        "-map",
        "0:v:0",
        "-frames:v",
        "1",
        "-q:v",
        "2",
        out,
      ],
      { timeoutMs: 30_000 },
    );
    return readFile(out);
  });

/**
 * Zurück auf das automatische Titelbild: neues poster aus der web-Variante (ohne das Video neu zu wandeln, gleiche
 * Wahl des Zeitpunkts und Maße wie beim Worker), thumb und eigene Datei weg. false, wenn die web-Variante fehlt.
 */
export async function resetPoster(db: Db, storage: Storage, workDir: string, m: Media) {
  const frame = await extractFrame(
    db,
    storage,
    workDir,
    m,
    Math.min(1, (m.durationMs ?? 0) / 2000),
  );
  if (!frame) return false;
  const info = await sharp(frame).metadata();
  // Wie buildPosterArgs: in 1280x720 (hochkant 720x1280) einpassen, nie hochskalieren, Seitenverhältnis bleibt.
  const long = 1280;
  const short = 720;
  const portrait = (info.height ?? 0) > (info.width ?? 0);
  const poster = await sharp(frame)
    .resize(portrait ? short : long, portrait ? long : short, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .jpeg({ quality: 85 })
    .toBuffer({ resolveWithObject: true });
  const type: PosterType = m.type === "reel" ? "reel" : "video";
  const thumbRendered = await renderPoster(poster.data, type, false);
  if (typeof thumbRendered === "string") throw new Error("thumb_failed");
  const pKey = storageKey(m.id, "poster", "jpg");
  const thumbRow = posterRows(m, thumbRendered, type)[1];
  const oldKeys = db
    .select()
    .from(mediaFile)
    .where(and(eq(mediaFile.mediaId, m.id), inArray(mediaFile.variant, ["poster", "thumb"])))
    .all()
    .map((f) => f.storageKey);
  // Erst die neuen Dateien, dann die Datenbank, zuletzt die alten Schlüssel: ein Abbruch lässt nie ein Medium ohne Titelbild zurück.
  await put(storage, pKey, poster.data);
  await put(storage, thumbRow.storageKey, thumbRendered.thumb);
  db.transaction((tx) => {
    tx.delete(mediaFile)
      .where(and(eq(mediaFile.mediaId, m.id), inArray(mediaFile.variant, ["poster", "thumb"])))
      .run();
    tx.insert(mediaFile)
      .values([
        {
          id: randomUUID(),
          ownerId: m.ownerId,
          mediaId: m.id,
          variant: "poster",
          storageKey: pKey,
          mime: "image/jpeg",
          sizeBytes: poster.data.length,
          width: poster.info.width,
          height: poster.info.height,
        },
        thumbRow,
      ])
      .run();
    tx.update(media)
      .set({ posterSource: "auto", updatedAt: new Date() })
      .where(eq(media.id, m.id))
      .run();
  });
  for (const k of oldKeys)
    if (k !== pKey && k !== thumbRow.storageKey) await storage.delete(k).catch(() => undefined);
  return true;
}
