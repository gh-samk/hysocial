import type { Key } from "@hysocial/i18n";
import { relUrl, type MediaFile, type MediaType, type Visibility } from "./media.ts";
import { collectionFeedPath } from "./share.ts";

/** Antworten von GET /api/public/media(/:publicId) (publicView in apps/api/src/media/routes.ts). */
export type PublicItem = {
  publicId: string;
  type: MediaType;
  title: string | null;
  description: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  createdAt: string;
  publishedAt: string | null;
  previewUrl: string | null;
};
export type PublicPage = { items: PublicItem[]; nextCursor: string | null };
export type PublicDetail = PublicItem & {
  visibility: Visibility;
  files: MediaFile[];
  tags: string[];
};
/** GET /api/public/collections und /api/public/collections/:publicId (apps/api/src/collections.ts). */
export type PublicCollectionEntry = {
  publicId: string;
  title: string;
  description: string;
};
export type PublicCollection = PublicCollectionEntry & {
  visibility: "public" | "unlisted";
  items: PublicItem[];
  nextCursor: string | null;
};

export type GridItem = Pick<PublicItem, "publicId" | "type" | "title" | "durationMs"> & {
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
};
export type ReelItem = {
  publicId: string;
  title: string | null;
  src: string;
  poster: string | null;
};

export const SECTION_PATH = {
  image: "/images",
  reel: "/reels",
  video: "/videos",
  podcast: "/podcasts",
} as const satisfies Record<MediaType, string>;
export const SECTION_KEY = {
  image: "media.typeImages",
  reel: "media.typeReels",
  video: "media.typeVideos",
  podcast: "media.typePodcasts",
} as const satisfies Record<MediaType, Key>;
export const DESC_KEY = {
  image: "seo.descImages",
  reel: "seo.descReels",
  video: "seo.descVideos",
  podcast: "seo.descPodcasts",
} as const satisfies Record<MediaType, Key>;

/** Ereignis, mit dem das Raster dem Vollbild nachgeladene Reels meldet. */
export const REELS_EVENT = "hysocial:reels-added";

export const toGridItem = (m: PublicItem): GridItem => ({
  publicId: m.publicId,
  type: m.type,
  title: m.title,
  durationMs: m.durationMs,
  width: m.width,
  height: m.height,
  thumbUrl: m.previewUrl && relUrl(m.previewUrl),
});

/** Öffentliche Reels sind ohne Signatur abrufbar (Datei-Route prüft Rechte); das Poster ist die Vorschau der Liste. */
export const toReel = (g: GridItem): ReelItem => ({
  publicId: g.publicId,
  title: g.title,
  src: `/api/files/${g.publicId}/web`,
  poster: g.thumbUrl,
});

/** Nächster Eintrag im Vollbild: kein Umbruch, am Rand bleibt der Index und edge benennt den Rand. */
export function reelStep(
  index: number,
  dir: -1 | 1,
  total: number,
): { index: number; edge: "first" | "last" | null } {
  const next = index + dir;
  if (next < 0) return { index: 0, edge: "first" };
  if (next >= total) return { index: Math.max(total - 1, 0), edge: "last" };
  return { index: next, edge: null };
}

/** Quelle und Vorschaubild für den Player je Typ (Bilder haben keinen Player). */
export function playerSources(
  type: MediaType,
  files: Pick<MediaFile, "variant" | "url">[],
  rel: (url: string) => string = relUrl,
): { src: string; poster: string | null } | null {
  if (type === "image") return null;
  const url = (v: string) => files.find((f) => f.variant === v)?.url;
  const src = url("web");
  if (!src) return null;
  const art = url(type === "podcast" ? "cover" : "poster");
  return { src: rel(src), poster: art ? rel(art) : null };
}

export const listUrl = (type: MediaType, cursor?: string | null) =>
  `/api/public/media?${new URLSearchParams({ type, ...(cursor ? { cursor } : {}) })}`;

// ---------- Sammlungen, Tags, Suche ----------

export const collectionPath = (publicId: string) => `/c/${publicId}`;
export const tagPath = (tag: string) => `/tag/${encodeURIComponent(tag)}`;

/** Hängt cursor an eine Adresse an, die schon eine Query haben darf. */
export const withCursor = (base: string, cursor: string) =>
  `${base}${base.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor)}`;

export const SEARCH_MAX_WORDS = 5;
export const SEARCH_MAX_LENGTH = 100;
const SEARCH_WORD = /[\p{L}\p{N}]+/gu;

/** Eingabe wie buildMatchQuery der API: höchstens 100 Zeichen und 5 Wörter zählen. */
export function searchInput(raw: string): { q: string; truncated: boolean; hasTerms: boolean } {
  const trimmed = raw.trim();
  const q = trimmed.slice(0, SEARCH_MAX_LENGTH);
  const words = q.match(SEARCH_WORD)?.length ?? 0;
  return {
    q,
    truncated: trimmed.length > SEARCH_MAX_LENGTH || words > SEARCH_MAX_WORDS,
    hasTerms: words > 0,
  };
}

export const searchApiUrl = (q: string, cursor?: string | null) =>
  `/api/public/search?${new URLSearchParams({ q, ...(cursor ? { cursor } : {}) })}`;
export const searchPageUrl = (q: string, locale: string, cursor?: string | null, n?: number) =>
  `/search?${new URLSearchParams({
    q,
    ...(cursor ? { cursor } : {}),
    ...(n ? { n: String(n) } : {}),
    lang: locale,
  })}`;

export type SearchState = "idle" | "results" | "empty" | "noTerms" | "error" | "rateLimited";
/** Zustand der Suchseite; die API trennt "leer" und "nur Sonderzeichen" nicht, daher prüft die Eingabe. */
export function searchState(
  input: { q: string; hasTerms: boolean },
  res: { status: number; data: PublicPage | null } | null,
): SearchState {
  if (!input.q) return "idle";
  if (!input.hasTerms) return "noTerms";
  if (res?.status === 429) return "rateLimited";
  if (!res?.data) return "error";
  return res.data.items.length ? "results" : "empty";
}

/** Autodiscovery-Pfad je Seite; null = keine Feed-Adresse (unlisted-Sammlung, Tag, Suche). */
export type FeedPage =
  | { kind: "type"; type: MediaType }
  | { kind: "collection"; publicId: string; visibility: "public" | "unlisted" }
  | { kind: "none" };
export function feedPath(page: FeedPage): string | null {
  if (page.kind === "type") return `/feed/${SECTION_PATH[page.type].slice(1)}.xml`;
  if (page.kind === "collection" && page.visibility === "public")
    return collectionFeedPath(page.publicId);
  return null;
}
