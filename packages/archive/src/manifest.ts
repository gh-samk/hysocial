import { Buffer } from "node:buffer";
import { z } from "zod";
import { ArchiveError } from "./tar.ts";

export const ARCHIVE_FORMAT = "hysocial-archive";
export const ARCHIVE_VERSION = 1;
export const MANIFEST_NAME = "manifest.json";
export const README_NAME = "README.txt";
export const MAX_MANIFEST_BYTES = 16 * 1024 * 1024;

/** Base64-Zeichen; reicht für knapp 3 MB Bild, das 512-px-Profilbild hat etwa 50 KB. */
const MAX_AVATAR_B64 = 4 * 1024 * 1024;
/** Cover höchstens 2000 px, JPEG q82: auch Rauschen bleibt unter 3,6 MB als Base64; mit Postern (8 MB) bleibt das Manifest unter 16 MiB. */
export const MAX_COVER_B64 = 4 * 1024 * 1024;
/** Eigenes Titelbild (JPEG 1280x720 bzw. 720x1280, meist 100 bis 400 KB) als Base64. */
export const MAX_POSTER_B64 = 1_500_000;
export const PUBLIC_ID = /^[a-z2-7]{16}$/;
const FILE_PATH = /^media\/[a-z2-7]{16}\/original\.[a-z0-9]{1,5}$/;

/** Einzig erlaubte Dateinamen im Archiv außer manifest.json: README.txt und Originale. */
export const entryPathOk = (name: string) => name === README_NAME || FILE_PATH.test(name);

const publicId = z.string().regex(PUBLIC_ID);
const iso = z.iso.datetime();

const mediaSchema = z.object({
  publicId,
  type: z.enum(["image", "reel", "video", "podcast"]),
  title: z.string().max(200),
  description: z.string().max(5000),
  visibility: z.enum(["public", "unlisted", "private"]),
  publishedAt: iso.nullable(),
  season: z.int().min(1).max(9999).nullable(),
  episode: z.int().min(1).max(9999).nullable(),
  explicit: z.boolean(),
  tags: z.array(z.string().min(1).max(100)).max(50),
  // Optional: Archive vor m5 haben kein eigenes Titelbild (Version bleibt 1, ältere Instanzen verwerfen die Felder still).
  posterSource: z.enum(["auto", "custom"]).optional(),
  // Optional: Archive vor dem KI-Zugang haben kein Herkunftsfeld (fehlt = "user").
  createdVia: z.enum(["user", "ai"]).optional(),
  poster: z.string().max(MAX_POSTER_B64).optional(),
  file: z.object({
    path: z.string().regex(FILE_PATH),
    size: z.int().nonnegative(),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    mime: z.string().max(255), // nur Hinweis, der Worker prüft den Inhalt
  }),
});

const collectionSchema = z.object({
  publicId,
  title: z.string().min(1).max(200),
  description: z.string().max(5000),
  visibility: z.enum(["public", "unlisted", "private"]),
  items: z.array(publicId).max(10_000),
});

const noteSchema = z.object({
  publicId,
  body: z.string().refine((s) => [...s].length >= 1 && [...s].length <= 200), // Unicode-Zeichen, nicht UTF-16
  visibility: z.enum(["public", "unlisted", "private"]),
  createdVia: z.enum(["user", "ai"]).optional(), // fehlt in älteren Archiven (= "user")
  createdAt: iso,
  publishedAt: iso.optional(),
});

const settingsSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(5000),
  language: z.enum(["de", "en"]),
  author: z.string().max(200).nullable(),
  category: z.string().max(200).nullable(),
  explicit: z.boolean(),
  /** Seit dem eigenen Podcast-Cover immer null (ältere Archive verweisen hier auf ein Bild-Medium; der Import ignoriert es). */
  coverPublicId: publicId.nullable(),
  embedPolicy: z.enum(["any", "list", "off"]),
  embedOrigins: z.array(z.string().max(255)).max(20),
  // Optional: Archive vor M3 haben beide Felder nicht. Der Import prüft theme gegen die Themenliste der API.
  theme: z.string().max(40).optional(),
  statsEnabled: z.boolean().optional(),
  notesEnabled: z.boolean().optional(),
  autoplay: z.boolean().optional(),
  // Optional: Archive vor m5 haben Profilkopf und Inhaltsarten nicht (Version bleibt 1, ältere Instanzen verwerfen die Felder still).
  imagesEnabled: z.boolean().optional(),
  reelsEnabled: z.boolean().optional(),
  videosEnabled: z.boolean().optional(),
  podcastsEnabled: z.boolean().optional(),
  bio: z.string().max(2000).optional(),
  links: z
    .array(z.object({ url: z.string().max(500), label: z.string().max(200).nullable() }))
    .max(5) // wie LINKS_MAX der API (share/profile.ts); Archive mit weniger Links bleiben gültig
    .optional(),
  /** Profilbild als Base64 (WebP, 512 px, etwa 50 KB); der Import kodiert es neu. */
  avatar: z.string().max(MAX_AVATAR_B64).optional(),
  /** Podcast-Cover als Base64 (JPEG, bis 2000 px); der Import kodiert es neu. */
  cover: z.string().max(MAX_COVER_B64).optional(),
});

// Unbekannte Felder (z. B. ein fremdes password_hash) werden verworfen, nicht übernommen.
export const manifestSchema = z
  .object({
    format: z.literal(ARCHIVE_FORMAT),
    version: z.literal(ARCHIVE_VERSION),
    exportedAt: iso,
    appVersion: z.string().max(64),
    media: z.array(mediaSchema).max(100_000),
    skipped: z
      .array(z.object({ publicId, reason: z.enum(["processing", "failed"]) }))
      .max(100_000)
      .default([]),
    collections: z.array(collectionSchema).max(10_000),
    // Fehlt in Archiven vor den Kurzbeiträgen; Version bleibt 1, ältere Instanzen verwerfen das Feld still.
    notes: z.array(noteSchema).max(100_000).default([]),
    settings: settingsSchema.nullable(),
  })
  .superRefine((m, ctx) => {
    const bad = (message: string) => ctx.addIssue({ code: "custom", message });
    const ids = new Set(m.media.map((x) => x.publicId));
    if (ids.size !== m.media.length) bad("doppelte publicId bei Medien");
    for (const x of m.media)
      if (!x.file.path.startsWith(`media/${x.publicId}/`))
        bad("Dateipfad passt nicht zur publicId");
    if (new Set(m.collections.map((c) => c.publicId)).size !== m.collections.length)
      bad("doppelte publicId bei Sammlungen");
    for (const c of m.collections)
      if (c.items.some((i) => !ids.has(i)) || new Set(c.items).size !== c.items.length)
        bad("Sammlung verweist auf unbekannte oder doppelte Medien");
    if (new Set(m.notes.map((n) => n.publicId)).size !== m.notes.length)
      bad("doppelte publicId bei Kurzbeiträgen");
    if (m.settings?.coverPublicId && !ids.has(m.settings.coverPublicId))
      bad("Cover verweist auf unbekanntes Medium");
  });

export type Manifest = z.output<typeof manifestSchema>;
export type ManifestMedia = Manifest["media"][number];

/** Validiert, serialisiert und liefert den ersten TAR-Eintrag des Archivs. */
export function manifestEntry(manifest: z.input<typeof manifestSchema>) {
  const parsed = manifestSchema.safeParse(manifest);
  if (!parsed.success) throw new ArchiveError("manifest", z.prettifyError(parsed.error));
  const data = Buffer.from(JSON.stringify(parsed.data), "utf8");
  if (data.length > MAX_MANIFEST_BYTES) throw new ArchiveError("limit", "Manifest zu groß");
  return { name: MANIFEST_NAME, size: data.length, source: [data] };
}
