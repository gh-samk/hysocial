import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import {
  embedPolicies,
  instanceProfile,
  media,
  mediaFile,
  owner,
  themes,
  type Db,
} from "@hysocial/db";
import { bad, parse } from "../http.ts";
import type { MediaRoutesEnv } from "../media/routes.ts";
import { mediaViews, UUID, type Vars } from "../media/shared.ts";
import { parseEmbedOrigins } from "./domain.ts";

// Apple-Podcasts-Oberkategorien; fest, damit kein Freitext in Feeds und Verwaltung landet.
export const CATEGORIES = [
  "Arts",
  "Business",
  "Comedy",
  "Education",
  "Fiction",
  "Government",
  "Health & Fitness",
  "History",
  "Kids & Family",
  "Leisure",
  "Music",
  "News",
  "Religion & Spirituality",
  "Science",
  "Society & Culture",
  "Sports",
  "Technology",
  "True Crime",
  "TV & Film",
] as const;

export type Site = {
  title: string;
  description: string;
  language: "de" | "en";
  author: string | null;
  category: (typeof CATEGORIES)[number] | null;
  explicit: boolean;
  coverMediaId: string | null;
  embedPolicy: (typeof embedPolicies)[number];
  embedOrigins: string[];
  theme: (typeof themes)[number];
  statsEnabled: boolean;
  notesEnabled: boolean;
  autoplay: boolean;
};

/** Gespeicherte Einstellungen oder Standardwerte (Titel = Besitzername, Einbetten überall erlaubt). */
export function loadSite(db: Db): Site {
  const row = db.select().from(instanceProfile).where(eq(instanceProfile.id, 1)).get();
  if (!row)
    return {
      title: db.select({ name: owner.name }).from(owner).get()?.name ?? "HySocial",
      description: "",
      language: "de",
      author: null,
      category: null,
      explicit: false,
      coverMediaId: null,
      embedPolicy: "any",
      embedOrigins: [],
      theme: "standard",
      statsEnabled: true,
      notesEnabled: false,
      autoplay: true,
    };
  let origins: unknown = [];
  try {
    origins = JSON.parse(row.embedOrigins);
  } catch {
    // beschädigter Eintrag: wie leer behandeln (Richtlinie "list" blockiert dann alles)
  }
  return {
    title: row.title,
    description: row.description,
    language: row.language,
    author: row.author,
    category: CATEGORIES.find((c) => c === row.category) ?? null,
    explicit: row.explicit,
    coverMediaId: row.coverMediaId,
    embedPolicy: row.embedPolicy,
    embedOrigins: parseEmbedOrigins(origins) ?? [],
    theme: row.theme,
    statsEnabled: row.statsEnabled,
    notesEnabled: row.notesEnabled,
    autoplay: row.autoplay,
  };
}

/** Podcast-Cover der Instanz (öffentliches, fertiges Bild) in der gewünschten Variante; null ohne Cover oder ohne Variante. */
export function siteCover(
  db: Db,
  fileUrl: (publicId: string, variant: string, signed: boolean) => string,
  variant: "feed" | "thumb",
): string | null {
  const id = loadSite(db).coverMediaId;
  const cover = id
    ? db
        .select()
        .from(media)
        .where(and(eq(media.id, id), eq(media.visibility, "public"), eq(media.status, "ready")))
        .get()
    : undefined;
  const has =
    cover &&
    db
      .select({ id: mediaFile.id })
      .from(mediaFile)
      .where(and(eq(mediaFile.mediaId, cover.id), eq(mediaFile.variant, variant)))
      .get();
  return cover && has ? fileUrl(cover.publicId, variant, false) : null;
}

const putBody = z.strictObject({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).default(""),
  language: z.enum(["de", "en"]).default("de"),
  author: z
    .string()
    .trim()
    .max(200)
    .transform((a) => a || null)
    .nullable()
    .default(null),
  category: z.enum(CATEGORIES).nullable().default(null),
  explicit: z.boolean().default(false),
  coverMediaId: z.string().regex(UUID).nullable().default(null),
  embedPolicy: z.enum(embedPolicies).default("any"),
  embedOrigins: z.array(z.string().max(255)).max(20).default([]),
});

// Nur Felder der Einstellungsseite; fehlende Felder bleiben unverändert. Titel wie "Name der Instanz" (max. 120).
const patchBody = z
  .strictObject({
    title: z.string().trim().min(1).max(120),
    language: z.enum(["de", "en"]),
    theme: z.enum(themes),
    statsEnabled: z.boolean(),
    notesEnabled: z.boolean(),
    autoplay: z.boolean(),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0);

export function profileRoutes(env: MediaRoutesEnv, db: Db) {
  const r = new Hono<Vars>();
  const { authed, fileUrl } = mediaViews(env, db);

  r.get("/settings/site", authed, (c) => c.json(loadSite(db)));

  r.put("/settings/site", authed, async (c) => {
    const body = await parse(c, putBody);
    const origins = body && parseEmbedOrigins(body.embedOrigins);
    if (!body || !origins) return bad(c);
    const ownerId = c.get("ownerId");
    // Cover nur aus einem eigenen Bild-Medium.
    if (
      body.coverMediaId &&
      !db
        .select({ id: media.id })
        .from(media)
        .where(
          and(eq(media.id, body.coverMediaId), eq(media.ownerId, ownerId), eq(media.type, "image")),
        )
        .get()
    )
      return bad(c);
    const values = { ...body, embedOrigins: JSON.stringify(origins), updatedAt: new Date() };
    db.insert(instanceProfile)
      .values({ id: 1, ownerId, ...values })
      .onConflictDoUpdate({ target: instanceProfile.id, set: values })
      .run();
    return c.json(loadSite(db));
  });

  r.patch("/settings/site", authed, async (c) => {
    const body = await parse(c, patchBody);
    if (!body) return bad(c);
    const values = { ...body, updatedAt: new Date() };
    // Ohne gespeicherte Zeile legt der Insert sie mit den Standardwerten (Titel = Besitzername) an.
    db.insert(instanceProfile)
      .values({ id: 1, ownerId: c.get("ownerId"), title: loadSite(db).title, ...values })
      .onConflictDoUpdate({ target: instanceProfile.id, set: values })
      .run();
    return c.json(loadSite(db));
  });

  r.get("/public/site", (c) => {
    const s = loadSite(db);
    return c.json({
      title: s.title,
      description: s.description,
      language: s.language,
      author: s.author,
      category: s.category,
      explicit: s.explicit,
      // JPEG-Variante für Podcast-Verzeichnisse (Apple akzeptiert kein WebP); ohne sie kein Cover im Feed.
      coverUrl: siteCover(db, fileUrl, "feed"),
      embedPolicy: s.embedPolicy,
      embedOrigins: s.embedOrigins,
      theme: s.theme, // Farbwelt ist kein Geheimnis: Base.astro setzt sie serverseitig
      notesEnabled: s.notesEnabled,
      autoplay: s.autoplay,
    });
  });

  return r;
}
