import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  embedPolicies,
  instanceProfile,
  media,
  mediaFile,
  mediaTypes,
  owner,
  themes,
  type Db,
} from "@hysocial/db";
import { storageKey, type Storage } from "@hysocial/storage";
import { bad, parse } from "../http.ts";
import type { MediaRoutesEnv } from "../media/routes.ts";
import { mediaViews, UUID, type Vars } from "../media/shared.ts";
import { squareAvatar } from "./avatar.ts";
import { parseEmbedOrigins } from "./domain.ts";

export const BIO_MAX = 300;
export const LINK_LABEL_MAX = 40;
export const LINKS_MAX = 2;
export const AVATAR_PATH = "/api/settings/avatar";
export const AVATAR_MAX_BYTES = 8 * 1024 * 1024;

// Steuerzeichen (außer \n), Zeilen-/Absatztrenner und Bidi-Steuerzeichen haben in Klartext nichts verloren.
const FORBIDDEN = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

/** Bio: NFC, getrimmt, höchstens 300 Unicode-Zeichen, nur \n als Steuerzeichen; leer ist erlaubt. Sonst null. */
export function normalizeBio(input: string): string | null {
  const s = input.replace(/\r\n?/g, "\n").normalize("NFC").trim();
  return [...s].length <= BIO_MAX && !FORBIDDEN.test(s.replaceAll("\n", "")) ? s : null;
}

export type ProfileLink = { url: string; label: string | null };

/** Profil-Links: höchstens 2, nur http(s) ohne Zugangsdaten und mailto mit Adresse; Label (optional) höchstens 40 Zeichen. Sonst null. */
export function normalizeLinks(
  input: { url: string; label?: string | null }[],
): ProfileLink[] | null {
  if (input.length > LINKS_MAX) return null;
  const out: ProfileLink[] = [];
  for (const l of input) {
    const raw = l.url.trim();
    let u: URL;
    try {
      u = new URL(raw);
    } catch {
      return null;
    }
    const web = u.protocol === "http:" || u.protocol === "https:";
    const ok = web
      ? !!u.hostname && !u.username && !u.password
      : u.protocol === "mailto:" && !!u.pathname;
    const label = (l.label ?? "").normalize("NFC").trim();
    if (
      !ok ||
      /[\s\p{Cc}]/u.test(raw) ||
      raw.length > 500 ||
      FORBIDDEN.test(label) ||
      [...label].length > LINK_LABEL_MAX
    )
      return null;
    out.push({ url: u.href, label: label || null });
  }
  return out;
}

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
  imagesEnabled: boolean;
  reelsEnabled: boolean;
  videosEnabled: boolean;
  podcastsEnabled: boolean;
  bio: string;
  links: ProfileLink[];
  avatarKey: string | null;
};

/** Medienarten, die öffentlich sichtbar sind (Tweets laufen über notesEnabled). */
export function enabledTypes(db: Db): (typeof mediaTypes)[number][] {
  const s = loadSite(db);
  const on = {
    image: s.imagesEnabled,
    reel: s.reelsEnabled,
    video: s.videosEnabled,
    podcast: s.podcastsEnabled,
  };
  return mediaTypes.filter((t) => on[t]);
}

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
      imagesEnabled: true,
      reelsEnabled: true,
      videosEnabled: true,
      podcastsEnabled: true,
      bio: "",
      links: [],
      avatarKey: null,
    };
  let origins: unknown = [];
  let links: ProfileLink[] = [];
  try {
    origins = JSON.parse(row.embedOrigins);
  } catch {
    // beschädigter Eintrag: wie leer behandeln (Richtlinie "list" blockiert dann alles)
  }
  try {
    links = normalizeLinks(JSON.parse(row.profileLinks)) ?? [];
  } catch {
    // beschädigter Eintrag: keine Links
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
    imagesEnabled: row.imagesEnabled,
    reelsEnabled: row.reelsEnabled,
    videosEnabled: row.videosEnabled,
    podcastsEnabled: row.podcastsEnabled,
    bio: row.bio,
    links,
    avatarKey: row.avatarKey,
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
    imagesEnabled: z.boolean(),
    reelsEnabled: z.boolean(),
    videosEnabled: z.boolean(),
    podcastsEnabled: z.boolean(),
    bio: z
      .string()
      .max(2000) // grobe Obergrenze vor der Zeichenzählung
      .refine((s) => normalizeBio(s) !== null)
      .transform((s) => normalizeBio(s)!),
    links: z
      .array(z.strictObject({ url: z.string().max(500), label: z.string().max(200).nullish() }))
      .max(LINKS_MAX)
      .refine((l) => normalizeLinks(l) !== null)
      .transform((l) => normalizeLinks(l)!),
  })
  .partial()
  .refine((b) => Object.keys(b).length > 0);

export function profileRoutes(env: MediaRoutesEnv, db: Db, storage?: Storage) {
  const r = new Hono<Vars>();
  const { authed, fileUrl } = mediaViews(env, db);
  const base = new URL(env.APP_URL).origin;

  /** Antwortform: avatarKey bleibt intern, nach außen nur die URL (v = Bild-ID, ändert sich bei jedem Wechsel). */
  const view = (s: Site) => {
    const { avatarKey, ...rest } = s;
    const links = rest.links.map((l) => ({
      ...l,
      kind: l.url.startsWith("mailto:") ? "mail" : "web",
    }));
    return {
      ...rest,
      links,
      avatarUrl: avatarKey ? `${base}/api/public/avatar?v=${avatarKey.split("/")[1]}` : null,
    };
  };
  const save = (ownerId: string, values: Partial<typeof instanceProfile.$inferInsert>) =>
    // Ohne gespeicherte Zeile legt der Insert sie mit den Standardwerten (Titel = Besitzername) an.
    db
      .insert(instanceProfile)
      .values({ id: 1, ownerId, title: loadSite(db).title, ...values, updatedAt: new Date() })
      .onConflictDoUpdate({ target: instanceProfile.id, set: { ...values, updatedAt: new Date() } })
      .run();

  r.get("/settings/site", authed, (c) => c.json(view(loadSite(db))));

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
    return c.json(view(loadSite(db)));
  });

  r.patch("/settings/site", authed, async (c) => {
    const body = await parse(c, patchBody);
    if (!body) return bad(c);
    // Mindestens eine Inhaltsart bleibt an (Stand nach dem Speichern).
    const { links, ...rest } = body;
    const next = { ...loadSite(db), ...rest };
    if (!(
      next.imagesEnabled ||
      next.reelsEnabled ||
      next.videosEnabled ||
      next.podcastsEnabled ||
      next.notesEnabled
    ))
      return bad(c);
    save(c.get("ownerId"), { ...rest, ...(links && { profileLinks: JSON.stringify(links) }) });
    return c.json(view(loadSite(db)));
  });

  if (storage) {
    // Profilbild: rohe Bilddatei als Body (kein Multipart); Antwort wie PATCH /settings/site.
    r.post(
      "/settings/avatar",
      authed,
      bodyLimit({ maxSize: AVATAR_MAX_BYTES, onError: (c) => c.json({ error: "too_large" }, 413) }),
      async (c) => {
        const out = await squareAvatar(Buffer.from(await c.req.arrayBuffer()));
        if (!out) return bad(c);
        const key = storageKey(randomUUID(), "thumb", "webp");
        const old = loadSite(db).avatarKey;
        await storage.put(key, Readable.from(out), out.length);
        save(c.get("ownerId"), { avatarKey: key });
        if (old) await storage.delete(old).catch(() => undefined);
        return c.json(view(loadSite(db)));
      },
    );

    r.delete("/settings/avatar", authed, async (c) => {
      const old = loadSite(db).avatarKey;
      if (old) {
        save(c.get("ownerId"), { avatarKey: null });
        await storage.delete(old).catch(() => undefined);
      }
      return c.json(view(loadSite(db)));
    });

    r.get("/public/avatar", async (c) => {
      const key = loadSite(db).avatarKey;
      const got = key ? await storage.get(key) : null;
      if (!got) return c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });
      return new Response(Readable.toWeb(got.stream) as ReadableStream, {
        headers: {
          "content-type": "image/webp",
          "content-length": String(got.size),
          "cache-control": "public, max-age=300",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
        },
      });
    });
  }

  r.get("/public/site", (c) => {
    const s = loadSite(db);
    const v = view(s);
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
      imagesEnabled: s.imagesEnabled,
      reelsEnabled: s.reelsEnabled,
      videosEnabled: s.videosEnabled,
      podcastsEnabled: s.podcastsEnabled,
      bio: s.bio,
      links: v.links,
      avatarUrl: v.avatarUrl,
    });
  });

  return r;
}
