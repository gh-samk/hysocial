import { relUrl, type MediaType } from "./media.ts";
import type { HomeFilter } from "./home.ts";

/** Eintrag von GET /api/public/feed (apps/api/src/public-feed.ts), nur die hier genutzten Felder. */
export type StreamEntry =
  | {
      kind: "media";
      publicId: string;
      type: MediaType;
      title: string | null;
      description: string | null;
      width: number | null;
      height: number | null;
      durationMs: number | null;
      createdAt: string;
      publishedAt: string | null;
      tags?: string[];
      /** Nur Podcast: aufgelöstes Cover (Folge, sonst Podcast-Cover der Instanz). */
      coverUrl?: string | null;
      previewUrl?: string | null;
      urls: { play?: string; poster?: string; display?: string };
    }
  | { kind: "note"; publicId: string; body: string; createdAt: string };
export type StreamPage = { items: StreamEntry[]; nextCursor: string | null };

type Base = { id: string; date: string };
export type VideoItem = Base & {
  type: "reel" | "video";
  title: string | null;
  description: string | null;
  tags: string[];
  src: string;
  poster: string | null;
  durationMs: number | null;
};
export type ImageItem = Base & {
  type: "image";
  title: string | null;
  description: string | null;
  src: string;
  width: number | null;
  height: number | null;
};
export type PodcastItem = Base & {
  type: "podcast";
  title: string | null;
  src: string;
  coverUrl: string | null;
  durationMs: number | null;
};
export type NoteItem = Base & { type: "note"; text: string };
export type StreamItem = VideoItem | ImageItem | PodcastItem | NoteItem;

/** Feed-Ansichten; jede hat eine eigene Adresse und eine eigene Abfolge. */
export type StreamFilter = Extract<HomeFilter, "all" | "reel" | "video" | "image">;
export const FILTER_PATH = {
  all: "/feed",
  reel: "/reels",
  video: "/videos",
  image: "/images",
} as const;

/** Öffentliche Beiträge sind ohne Signatur abrufbar; fehlt die Datei, fällt der Eintrag weg. */
export function toStream(e: StreamEntry): StreamItem | null {
  if (e.kind === "note") return { id: e.publicId, date: e.createdAt, type: "note", text: e.body };
  const base = { id: e.publicId, date: e.publishedAt ?? e.createdAt };
  const play = e.urls.play && relUrl(e.urls.play);
  if (e.type === "image")
    return e.urls.display
      ? {
          ...base,
          type: "image",
          title: e.title,
          description: e.description,
          src: relUrl(e.urls.display),
          width: e.width,
          height: e.height,
        }
      : null;
  if (!play) return null;
  if (e.type === "podcast")
    return {
      ...base,
      type: "podcast",
      title: e.title,
      src: play,
      coverUrl: e.coverUrl ? relUrl(e.coverUrl) : null,
      durationMs: e.durationMs,
    };
  return {
    ...base,
    type: e.type,
    title: e.title,
    description: e.description || null,
    tags: e.tags ?? [],
    src: play,
    poster: e.urls.poster ? relUrl(e.urls.poster) : null,
    durationMs: e.durationMs,
  };
}

/** Reels sind eigene Folien, alles Übrige zwischen zwei Reels ein Stapel von Karten. */
export type Block = { kind: "slide"; item: VideoItem } | { kind: "stack"; items: StreamItem[] };
export function toBlocks(items: readonly StreamItem[]): Block[] {
  const out: Block[] = [];
  for (const item of items) {
    if (item.type === "reel") out.push({ kind: "slide", item });
    else {
      const last = out.at(-1);
      if (last?.kind === "stack") last.items.push(item);
      else out.push({ kind: "stack", items: [item] });
    }
  }
  return out;
}
