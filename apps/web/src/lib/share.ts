import type { Key } from "@hysocial/i18n";
import { relUrl, type EditError, type MediaType } from "./media.ts";

/** Breiten der drei Größen im Einbetten-Dialog (Klein, Mittel, Groß; m5-spec 0.2). */
export const EMBED_WIDTHS = [480, 640, 800] as const;
export type EmbedPreset = 0 | 1 | 2;
export const PODCAST_EMBED_HEIGHT = 152;

/** Pixelmaße je Typ und Größe: Video 16:9, Reel 9:16 (Breite 270, 360, 450), Bild im Seitenverhältnis des Bildes (Standard 4:3), Podcast Audio-Player Höhe 152. */
export function embedSize(
  type: MediaType,
  preset: EmbedPreset,
  ratio?: number | null,
): { width: number; height: number } {
  const w = EMBED_WIDTHS[preset];
  if (type === "reel") return { width: Math.round((w * 9) / 16), height: Math.round(w) };
  if (type === "podcast") return { width: w, height: PODCAST_EMBED_HEIGHT };
  if (type === "image")
    return { width: w, height: Math.round(w / (ratio && ratio > 0 ? ratio : 4 / 3)) };
  return { width: w, height: Math.round((w * 9) / 16) };
}

/** Voreinstellung (Größe "Mittel") je Typ; die oEmbed-Antwort der API (apps/api/src/share/oembed.ts) führt eigene Standardmaße. */
export const EMBED_SIZE = {
  video: embedSize("video", 1),
  reel: embedSize("reel", 1),
  image: embedSize("image", 1),
  podcast: embedSize("podcast", 1),
} as const satisfies Record<MediaType, { width: number; height: number }>;

const escapeAttr = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** iframe-Code für einen Beitrag; src und title werden als Attributwerte escaped, kein allow-Attribut. */
export function embedCode(o: {
  origin: string;
  publicId: string;
  type: MediaType;
  title: string;
  size?: { width: number; height: number };
}): string {
  const { width, height } = o.size ?? EMBED_SIZE[o.type];
  const attrs = [
    ["src", `${o.origin}/embed/${o.publicId}`],
    ["title", o.title],
    ["width", String(width)],
    ["height", String(height)],
    ["loading", "lazy"],
  ];
  return `<iframe ${attrs.map(([k, v]) => `${k}="${escapeAttr(v!)}"`).join(" ")} allowfullscreen></iframe>`;
}

// ---------- Verwaltung "Teilen" ----------

/** Grenzen wie PUT /api/settings/site (apps/api/src/share/profile.ts). */
export const SITE_TITLE_MAX = 200;
export const SITE_DESCRIPTION_MAX = 5000;
export const SITE_AUTHOR_MAX = 200;
/** Apple Podcasts verlangt mindestens 1400 Pixel an der kürzeren Kante; Feeds nennen höchstens 50 Einträge. */
export const COVER_MIN = 1400;
export const FEED_MAX = 50;

/** Gespeicherter Wert = englischer Apple-Name (wie CATEGORIES der API), Anzeige übersetzt. */
export const CATEGORIES = [
  ["Arts", "share.catArts"],
  ["Business", "share.catBusiness"],
  ["Comedy", "share.catComedy"],
  ["Education", "share.catEducation"],
  ["Fiction", "share.catFiction"],
  ["Government", "share.catGovernment"],
  ["Health & Fitness", "share.catHealth"],
  ["History", "share.catHistory"],
  ["Kids & Family", "share.catKids"],
  ["Leisure", "share.catLeisure"],
  ["Music", "share.catMusic"],
  ["News", "share.catNews"],
  ["Religion & Spirituality", "share.catReligion"],
  ["Science", "share.catScience"],
  ["Society & Culture", "share.catSociety"],
  ["Sports", "share.catSports"],
  ["Technology", "share.catTechnology"],
  ["True Crime", "share.catTrueCrime"],
  ["TV & Film", "share.catTvFilm"],
] as const satisfies readonly (readonly [string, Key])[];

export const EMBED_POLICIES = ["any", "list", "off"] as const;
export type EmbedPolicy = (typeof EMBED_POLICIES)[number];
const POLICY_KEYS = {
  any: ["share.policyAny", "share.policyAnyHelp"],
  list: ["share.policyList", "share.policyListHelp"],
  off: ["share.policyOff", "share.policyOffHelp"],
} as const satisfies Record<EmbedPolicy, readonly [Key, Key]>;
export const policyKeys = (p: EmbedPolicy) => POLICY_KEYS[p];

/** Antwort von GET/PUT /api/settings/site. */
export type SiteSettings = {
  title: string;
  description: string;
  language: "de" | "en";
  author: string | null;
  category: string | null;
  explicit: boolean;
  coverMediaId: string | null;
  embedPolicy: EmbedPolicy;
  embedOrigins: string[];
};

/** Hinweis nur, wenn die Richtlinie restriktiver wird (Überall → Liste/Nirgends, Liste → Nirgends). */
export const policyTightened = (from: EmbedPolicy, to: EmbedPolicy) =>
  EMBED_POLICIES.indexOf(to) > EMBED_POLICIES.indexOf(from);

export type SiteField = "title" | "description" | "author";

export function validateSite(v: {
  title: string;
  description: string;
  author: string;
}): Partial<Record<SiteField, EditError>> {
  const out: Partial<Record<SiteField, EditError>> = {};
  if (!v.title.trim()) out.title = { key: "share.errorTitleRequired" };
  else if (v.title.trim().length > SITE_TITLE_MAX)
    out.title = { key: "share.errorTitleLong", params: { max: SITE_TITLE_MAX } };
  if (v.description.trim().length > SITE_DESCRIPTION_MAX)
    out.description = { key: "share.errorDescriptionLong", params: { max: SITE_DESCRIPTION_MAX } };
  if (v.author.trim().length > SITE_AUTHOR_MAX)
    out.author = { key: "share.errorAuthorLong", params: { max: SITE_AUTHOR_MAX } };
  return out;
}

export type CoverState = "ok" | "notPublic" | "noFeedVariant" | "small";
export type CoverInfo = {
  mediaId: string;
  title: string | null;
  /** Relative Vorschau-Adresse; null, wenn keine Vorschau-Variante existiert. */
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  state: CoverState;
};

const COVER_WARNING = {
  notPublic: "share.coverNotPublic",
  noFeedVariant: "share.coverNoFeed",
  small: "share.coverSmall",
} as const satisfies Record<Exclude<CoverState, "ok">, Key>;
/** Warntext zum Cover-Zustand; ohne Cover "coverMissing"; null, wenn alles in Ordnung ist. */
export const coverWarning = (cover: CoverInfo | null): Key | null =>
  cover === null ? "share.coverMissing" : cover.state === "ok" ? null : COVER_WARNING[cover.state];

/** Zustand des Cover-Mediums aus der Einzelabfrage GET /api/media/:id: öffentlich und fertig, Variante "feed", Mindestgröße. */
export function coverInfo(m: {
  id: string;
  title: string | null;
  visibility: string;
  status: string;
  width: number | null;
  height: number | null;
  files: { variant: string; url: string }[];
}): CoverInfo {
  const file = (v: string) => m.files.find((f) => f.variant === v)?.url;
  const thumb = file("thumb") ?? file("display");
  const small = m.width !== null && m.height !== null && Math.min(m.width, m.height) < COVER_MIN;
  return {
    mediaId: m.id,
    title: m.title,
    thumbUrl: thumb ? relUrl(thumb) : null,
    width: m.width,
    height: m.height,
    state:
      m.visibility !== "public" || m.status !== "ready"
        ? "notPublic"
        : file("feed") === undefined
          ? "noFeedVariant"
          : small
            ? "small"
            : "ok",
  };
}

/** Feed-Adressen der Instanz: Anzeigename, Pfad (Reihenfolge der Verwaltung). */
export const FEEDS = [
  ["feed.allLabel", "/feed.xml"],
  ["media.typeImages", "/feed/images.xml"],
  ["media.typeReels", "/feed/reels.xml"],
  ["media.typeVideos", "/feed/videos.xml"],
  ["media.typePodcasts", "/feed/podcasts.xml"],
] as const satisfies readonly (readonly [Key, string])[];

export const collectionFeedPath = (publicId: string) => `/feed/c-${publicId}.xml`;
