import type { Key } from "@hysocial/i18n";
import { relUrl, type MediaFile, type MediaType, type Visibility } from "./media.ts";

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
export type PublicDetail = PublicItem & { visibility: Visibility; files: MediaFile[] };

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
): { src: string; poster: string | null } | null {
  if (type === "image") return null;
  const url = (v: string) => files.find((f) => f.variant === v)?.url;
  const src = url("web");
  if (!src) return null;
  const art = url(type === "podcast" ? "cover" : "poster");
  return { src: relUrl(src), poster: art ? relUrl(art) : null };
}

export const listUrl = (type: MediaType, cursor?: string | null) =>
  `/api/public/media?${new URLSearchParams({ type, ...(cursor ? { cursor } : {}) })}`;
