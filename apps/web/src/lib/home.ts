import type { Key } from "@hysocial/i18n";
import { MEDIA_TYPES, relUrl, type MediaType } from "./media.ts";
import type { StreamEntry } from "./stream.ts";

/** Filter der Startseite; "all" = Übersicht aus Kategorie-Reihen. */
export type HomeFilter = "all" | MediaType | "note";
/** Inhaltsarten der Instanz (Schalter aus /api/public/site). */
export type TypeFlags = Record<MediaType | "note", boolean>;

/** Reihenfolge der Reihen auf der Startseite. */
export const HOME_ROWS = ["image", "reel", "video", "podcast", "note"] as const;
export type HomeRow = (typeof HOME_ROWS)[number];
export const HOME_ROW_SIZE = 4;
/** Videos sind breit: auf der Startseite nur die neuesten zwei. */
export const HOME_ROW_MAX: Partial<Record<HomeRow, number>> = { video: 2 };

/** Filter → ?types= der API; "all" ohne Parameter (Medien und, falls aktiv, Tweets). */
export const feedApiUrl = (filter: HomeFilter, cursor?: string | null, around?: string | null) => {
  const q = new URLSearchParams({
    ...(filter === "all" ? {} : { types: filter }),
    ...(cursor ? { cursor } : {}),
    ...(around ? { around } : {}),
  });
  return `/api/public/feed${q.size ? `?${q}` : ""}`;
};

export const isFilter = (v: unknown): v is HomeFilter =>
  v === "all" || v === "note" || (MEDIA_TYPES as readonly unknown[]).includes(v);

/** Adresse je Filter: jeder Filter ist eine eigene Seite (Direktlink), Podcasts und Tweets haben ihre Seiten. */
export const FILTER_HREF = {
  all: "/",
  image: "/images",
  reel: "/reels",
  video: "/videos",
  podcast: "/podcast",
  note: "/notes",
} as const satisfies Record<HomeFilter, string>;

const CHIPS: readonly {
  key: HomeFilter;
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

/** Filterleiste: "Alles" plus jede eingeschaltete Medienart. */
export const filterChips = (types: TypeFlags) =>
  CHIPS.filter((c) => c.key === "all" || (c.key !== "note" && types[c.key])); // Tweets: eigener Menüpunkt, kein Filter

/** Hinweis-Seite statt Inhalt, wenn die Art der Adresse abgeschaltet ist. */
export const KIND_NAME = {
  image: "mosaic.chipImages",
  reel: "mosaic.chipReels",
  video: "mosaic.chipVideos",
  podcast: "mosaic.chipPodcasts",
  note: "mosaic.chipNotes",
} as const satisfies Record<HomeRow, Key>;

export type HomeCard = {
  id: string;
  type: HomeRow;
  title: string | null;
  thumb: string | null;
  /** Bild: Breite durch Höhe, nie beschnitten; sonst nur für Bilder gesetzt. */
  ratio: number;
  text: string | null;
  durationMs: number | null;
  date: string;
};

/** Karte einer Reihe; ohne Bilddatei (Bild ohne Anzeige-Variante) entfällt der Eintrag. */
export function toCard(e: StreamEntry): HomeCard | null {
  if (e.kind === "note")
    return {
      id: e.publicId,
      type: "note",
      title: null,
      thumb: null,
      ratio: 1,
      text: e.body,
      durationMs: null,
      date: e.createdAt,
    };
  const url =
    e.type === "image"
      ? e.urls.display
      : e.type === "podcast"
        ? (e.coverUrl ?? e.previewUrl)
        : (e.urls.poster ?? e.previewUrl);
  if (e.type === "image" && !url) return null;
  return {
    id: e.publicId,
    type: e.type,
    title: e.title,
    thumb: url ? relUrl(url) : null,
    ratio: e.width && e.height ? e.width / e.height : 4 / 3,
    text: null,
    durationMs: e.durationMs,
    date: e.publishedAt ?? e.createdAt,
  };
}

/** Karte öffnet: Bild und Tweet die Einzelseite, Reel und Video den Feed an dieser Stelle, Podcast die Podcast-Seite. */
export const cardHref = (c: Pick<HomeCard, "id" | "type">, locale: string) => {
  const q = new URLSearchParams({ lang: locale });
  if (c.type === "note") return `/n/${c.id}?${q}`;
  if (c.type === "image") return `/p/${c.id}?${q}`;
  if (c.type === "podcast") return `/podcast?${q}`;
  return `${FILTER_HREF[c.type]}?${new URLSearchParams({ start: c.id, lang: locale })}`;
};
