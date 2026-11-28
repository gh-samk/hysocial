import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { embedPolicies, instanceProfile, mediaTypes, owner, themes, type Db } from "@hysocial/db";
import { storageKey, type Storage } from "@hysocial/storage";
import { bad, parse } from "../http.ts";
import type { MediaRoutesEnv } from "../media/routes.ts";
import { mediaViews, type Vars } from "../media/shared.ts";
import { podcastCover, squareAvatar } from "./avatar.ts";
import { parseEmbedOrigins } from "./domain.ts";

export const BIO_MAX = 300;
export const LINK_LABEL_MAX = 40;
export const LINKS_MAX = 5;
export const AVATAR_PATH = "/api/settings/avatar";
export const AVATAR_MAX_BYTES = 8 * 1024 * 1024;
export const COVER_PATH = "/api/settings/podcast-cover";
export const COVER_MAX_BYTES = 20 * 1024 * 1024;

// Steuerzeichen (außer \n), Zeilen-/Absatztrenner und Bidi-Steuerzeichen haben in Klartext nichts verloren.
const FORBIDDEN = /[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;

/** Bio: NFC, getrimmt, höchstens 300 Unicode-Zeichen, nur \n als Steuerzeichen; leer ist erlaubt. Sonst null. */
export function normalizeBio(input: string): string | null {
  const s = input.replace(/\r\n?/g, "\n").normalize("NFC").trim();
  return [...s].length <= BIO_MAX && !FORBIDDEN.test(s.replaceAll("\n", "")) ? s : null;
}

export type ProfileLink = { url: string; label: string | null };

/** Telefonnummer wie getippt ("+49 170 1234567", "tel:…") zu `tel:+491701234567`: nur Ziffern (führendes + optional), 5 bis 20 Ziffern. Sonst null. */
export function normalizeTel(raw: string): string | null {
  const m = /^(?:tel:)?(\+?)([\d\s\-()]*)$/i.exec(raw.trim());
  const digits = m?.[2]?.replace(/\D/g, "") ?? "";
  return m && digits.length >= 5 && digits.length <= 20 ? `tel:${m[1]}${digits}` : null;
}

/** Profil-Links: höchstens 5, http(s) ohne Zugangsdaten, mailto mit Adresse oder Telefonnummer (tel:); Label (optional) höchstens 40 Zeichen. Sonst null. */
export function normalizeLinks(
  input: { url: string; label?: string | null }[],
): ProfileLink[] | null {
  if (input.length > LINKS_MAX) return null;
  const out: ProfileLink[] = [];
  for (const l of input) {
    const raw = l.url.trim();
    const tel = raw.length <= 500 ? normalizeTel(raw) : null;
    let u: URL;
    try {
      u = new URL(tel ?? raw);
    } catch {
      return null;
    }
    const web = u.protocol === "http:" || u.protocol === "https:";
    const ok = web
      ? !!u.hostname && !u.username && !u.password
      : u.protocol === "mailto:"
        ? !!u.pathname
        : tel !== null;
    const label = (l.label ?? "").normalize("NFC").trim();
    if (
      !ok ||
      (!tel && /[\s\p{Cc}]/u.test(raw)) ||
      raw.length > 500 ||
      FORBIDDEN.test(label) ||
      [...label].length > LINK_LABEL_MAX
    )
      return null;
    out.push({ url: tel ?? u.href, label: label || null });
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
  coverKey: string | null;
  coverPx: number | null;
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
      coverKey: null,
      coverPx: null,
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
    coverKey: row.coverKey,
    coverPx: row.coverPx,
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

/** Öffentliche Adresse des Podcast-Covers (JPEG); v = Datei-ID, ändert sich bei jedem Wechsel. Endung .jpg, weil Verzeichnisse sie erwarten. */
export const coverUrlOf = (base: string, coverKey: string | null) =>
  coverKey ? `${base}/api/public/podcast-cover.jpg?v=${coverKey.split("/")[1]}` : null;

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
  const { authed } = mediaViews(env, db);
  const base = new URL(env.APP_URL).origin;

  /** Antwortform: avatarKey und coverKey bleiben intern, nach außen nur die URLs (v = Bild-ID, ändert sich bei jedem Wechsel). */
  const view = (s: Site) => {
    const { avatarKey, coverKey, ...rest } = s;
    const links = rest.links.map((l) => ({
      ...l,
      kind: l.url.startsWith("mailto:") ? "mail" : l.url.startsWith("tel:") ? "phone" : "web",
    }));
    return {
      ...rest,
      links,
      avatarUrl: avatarKey ? `${base}/api/public/avatar?v=${avatarKey.split("/")[1]}` : null,
      coverUrl: coverUrlOf(base, coverKey),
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

    // Podcast-Cover: rohe Bilddatei als Body; liegt als eigene Datei im Storage, ohne media-Zeile.
    r.post(
      "/settings/podcast-cover",
      authed,
      bodyLimit({ maxSize: COVER_MAX_BYTES, onError: (c) => c.json({ error: "too_large" }, 413) }),
      async (c) => {
        const out = await podcastCover(Buffer.from(await c.req.arrayBuffer()));
        if (!out) return bad(c);
        const key = storageKey(randomUUID(), "feed", "jpg");
        const old = loadSite(db).coverKey;
        await storage.put(key, Readable.from(out.data), out.data.length);
        save(c.get("ownerId"), { coverKey: key, coverPx: out.px });
        if (old) await storage.delete(old).catch(() => undefined);
        return c.json(view(loadSite(db)));
      },
    );

    r.delete("/settings/podcast-cover", authed, async (c) => {
      const old = loadSite(db).coverKey;
      if (old) {
        save(c.get("ownerId"), { coverKey: null, coverPx: null });
        await storage.delete(old).catch(() => undefined);
      }
      return c.json(view(loadSite(db)));
    });

    r.get("/public/podcast-cover.jpg", async (c) => {
      const key = loadSite(db).coverKey;
      const got = key ? await storage.get(key) : null;
      if (!got) return c.json({ error: "not_found" }, 404, { "cache-control": "no-store" });
      return new Response(Readable.toWeb(got.stream) as ReadableStream, {
        headers: {
          "content-type": "image/jpeg",
          "content-length": String(got.size),
          "cache-control": "public, max-age=300",
          "x-content-type-options": "nosniff",
          "content-security-policy": "default-src 'none'; sandbox",
        },
      });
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
      coverUrl: v.coverUrl, // JPEG für Podcast-Verzeichnisse (Apple akzeptiert kein WebP)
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
