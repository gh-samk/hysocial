import type { Key } from "@hysocial/i18n";
import { MEDIA_TYPES, relUrl, type MediaType } from "./media.ts";

/** Chip-Auswahl der Startseite; "all" = gemischt. */
export type MosaicFilter = "all" | MediaType | "note";

/** Ein Eintrag von GET /api/public/feed (apps/api/src/public-feed.ts), nur die hier genutzten Felder. */
export type FeedEntry =
  | {
      kind: "media";
      publicId: string;
      type: MediaType;
      title: string | null;
      durationMs: number | null;
      previewUrl: string | null;
    }
  | { kind: "note"; publicId: string; body: string };
export type FeedPage = { items: FeedEntry[]; nextCursor: string | null };

export type MosaicTile = {
  id: string;
  type: MediaType | "note";
  title: string | null;
  thumbUrl: string | null;
  durationMs: number | null;
  text: string | null;
};

export const toTile = (e: FeedEntry): MosaicTile =>
  e.kind === "note"
    ? { id: e.publicId, type: "note", title: null, thumbUrl: null, durationMs: null, text: e.body }
    : {
        id: e.publicId,
        type: e.type,
        title: e.title,
        thumbUrl: e.previewUrl && relUrl(e.previewUrl),
        durationMs: e.durationMs,
        text: null,
      };

/** Gedanken ab dieser Länge (Unicode-Zeichen) bekommen die breite Kachel 2:1. */
export const NOTE_WIDE_FROM = 71;
const RATIO = { reel: 9 / 16, video: 16 / 9, image: 1, podcast: 1 } as const;

/** Festes Seitenverhältnis (Breite durch Höhe) je Typ, nie aus den Maßen der Quelle (Spezifikation 5.1). */
export const tileRatio = (t: Pick<MosaicTile, "type" | "text">): number =>
  t.type === "note" ? ([...(t.text ?? "")].length >= NOTE_WIDE_FROM ? 2 : 1) : RATIO[t.type];

/** Kachel öffnet den Feed an ihrer Stelle; ein Gedanke öffnet seine Einzelseite. */
export const tileHref = (t: Pick<MosaicTile, "id" | "type">, locale: string) =>
  t.type === "note"
    ? `/n/${t.id}?lang=${locale}`
    : `/feed?${new URLSearchParams({ start: t.id, lang: locale })}`;

/** Filter → ?types= der API; "all" ohne Parameter (Medien und, falls aktiv, Gedanken). */
export const feedApiUrl = (
  filter: MosaicFilter,
  cursor?: string | null,
  around?: string | null,
) => {
  const q = new URLSearchParams({
    ...(filter === "all" ? {} : { types: filter }),
    ...(cursor ? { cursor } : {}),
    ...(around ? { around } : {}),
  });
  return `/api/public/feed${q.size ? `?${q}` : ""}`;
};

export const isFilter = (v: unknown): v is MosaicFilter =>
  v === "all" || v === "note" || (MEDIA_TYPES as readonly unknown[]).includes(v);

const CHIPS: readonly {
  key: MosaicFilter;
  icon: "grid" | "image" | "reel" | "video" | "podcast" | "note";
  label: Key;
}[] = [
  { key: "all", icon: "grid", label: "mosaic.chipAll" },
  { key: "image", icon: "image", label: "mosaic.chipImages" },
  { key: "reel", icon: "reel", label: "mosaic.chipReels" },
  { key: "video", icon: "video", label: "mosaic.chipVideos" },
  { key: "podcast", icon: "podcast", label: "mosaic.chipPodcasts" },
  { key: "note", icon: "note", label: "mosaic.chipNotes" },
];

/** Chips in Reihenfolge der Spezifikation; Gedanken nur bei aktivem Bereich. */
export const filterChips = (notesEnabled: boolean) =>
  CHIPS.filter((c) => c.key !== "note" || notesEnabled);
