import { createT, type Locale } from "@hysocial/i18n";
import { relUrl, type MediaType } from "./media.ts";
import type { NoteData } from "./notes.ts";
import { DESC_KEY, SECTION_KEY, SECTION_PATH } from "./public.ts";
import { uuid5 } from "./uuid5.ts";
import { el, tag } from "./xml.ts";

/** Antwort von GET /api/public/feed-items (apps/api/src/share/feed.ts). */
export type FeedItem = {
  publicId: string;
  title: string | null;
  description: string | null;
  publishedAt: string | null;
  createdAt: string;
  durationMs: number | null;
  season: number | null;
  episode: number | null;
  explicit: boolean;
  enclosure: { variant: "web" | "display"; mime: string; sizeBytes: number };
  hasFeedImage: boolean;
};
export type FeedData = {
  collection: { title: string; description: string } | null;
  items: FeedItem[];
};
/** Auszug aus GET /api/public/site. */
export type FeedSite = {
  title: string;
  description: string;
  language: Locale;
  author: string | null;
  category: string | null;
  explicit: boolean;
  coverUrl: string | null;
};

/** Namensraum für podcast:guid laut Podcasting-2.0-Spezifikation. */
const PODCAST_NAMESPACE = "ead4c236-bf58-58c6-a2c6-a6b28d128cb6";
const NS_ITUNES = "http://www.itunes.com/dtds/podcast-1.0.dtd";
const NS_PODCAST = "https://podcastindex.org/namespace/1.0";

export type Channel = {
  title: string;
  link: string;
  description: string;
  language: Locale;
  selfUrl: string;
  /** Nur im Podcast-Feed (Typ podcast). */
  podcast?: {
    author: string | null;
    category: string | null;
    explicit: boolean;
    imageUrl: string | null;
    guid: string;
  };
};

/** Pfad der Feed-Adresse je Typ, z. B. /images -> images (Adresse /feed/images.xml). */
export const typeSlug = (type: MediaType) => SECTION_PATH[type].slice(1);
export const TYPE_BY_SLUG: Record<string, MediaType> = {
  images: "image",
  reels: "reel",
  videos: "video",
  podcasts: "podcast",
};

/** Kanal-Kopf je Quelle; alle Adressen aus origin (APP_URL), nie aus dem Host-Header. */
export function channelFor(
  origin: string,
  site: FeedSite,
  source: { type?: MediaType; collectionId?: string },
  data: FeedData,
): Channel {
  const t = createT(site.language);
  const fallback = t("seo.siteDescription", { name: site.title });
  if (source.collectionId && data.collection)
    return {
      title: data.collection.title,
      link: `${origin}/c/${source.collectionId}`,
      description: data.collection.description || fallback,
      language: site.language,
      selfUrl: `${origin}/feed/c-${source.collectionId}.xml`,
    };
  if (source.type === "podcast") {
    const selfUrl = `${origin}/feed/podcasts.xml`;
    return {
      title: site.title,
      link: `${origin}${SECTION_PATH.podcast}`,
      description: site.description || t(DESC_KEY.podcast, { site: site.title }),
      language: site.language,
      selfUrl,
      podcast: {
        author: site.author,
        category: site.category,
        explicit: site.explicit,
        imageUrl: site.coverUrl && `${origin}${relUrl(site.coverUrl)}`,
        // Spezifikation: Feed-Adresse ohne Schema und ohne abschließende Schrägstriche.
        guid: uuid5(selfUrl.replace(/^https?:\/\//, "").replace(/\/+$/, ""), PODCAST_NAMESPACE),
      },
    };
  }
  if (source.type)
    return {
      title: `${site.title} – ${t(SECTION_KEY[source.type])}`,
      link: `${origin}${SECTION_PATH[source.type]}`,
      description: t(DESC_KEY[source.type], { site: site.title }),
      language: site.language,
      selfUrl: `${origin}/feed/${typeSlug(source.type)}.xml`,
    };
  return {
    title: site.title,
    link: `${origin}/`,
    description: site.description || fallback,
    language: site.language,
    selfUrl: `${origin}/feed.xml`,
  };
}

const bool = (b: boolean) => (b ? "true" : "false");

function itemXml(
  origin: string,
  i: FeedItem,
  untitled: string,
  podcast: Channel["podcast"],
): string {
  const url = `${origin}/p/${i.publicId}`;
  return el(
    "item",
    {},
    [
      tag("title", i.title?.trim() || untitled),
      tag("link", url),
      tag("description", i.description?.trim()),
      tag("guid", url, { isPermaLink: "true" }),
      tag("pubDate", new Date(i.publishedAt ?? i.createdAt).toUTCString()),
      el("enclosure", {
        url: `${origin}/api/files/${i.publicId}/${i.enclosure.variant}`,
        length: i.enclosure.sizeBytes,
        type: i.enclosure.mime,
      }),
      ...(podcast
        ? [
            i.durationMs === null ? "" : tag("itunes:duration", Math.round(i.durationMs / 1000)),
            tag("itunes:episode", i.episode),
            tag("itunes:season", i.season),
            tag("itunes:episodeType", "full"),
            tag("itunes:explicit", bool(i.explicit)),
            // Folge ohne eigenes Cover: das Podcast-Cover des Kanals.
            i.hasFeedImage
              ? el("itunes:image", { href: `${origin}/api/files/${i.publicId}/feed` })
              : podcast.imageUrl
                ? el("itunes:image", { href: podcast.imageUrl })
                : "",
          ]
        : []),
    ].join(""),
  );
}

/** RSS 2.0, mit iTunes- und Podcasting-2.0-Feldern, wenn channel.podcast gesetzt ist; Texte sind Klartext. */
export function rssXml(origin: string, channel: Channel, items: FeedItem[]): string {
  const untitled = createT(channel.language)("media.untitled");
  const p = channel.podcast;
  const body = [
    tag("title", channel.title),
    tag("link", channel.link),
    tag("description", channel.description),
    tag("language", channel.language),
    el("atom:link", { href: channel.selfUrl, rel: "self", type: "application/rss+xml" }),
    ...(p
      ? [
          tag("itunes:author", p.author),
          tag("itunes:explicit", bool(p.explicit)),
          p.category ? el("itunes:category", { text: p.category }) : "",
          p.imageUrl ? el("itunes:image", { href: p.imageUrl }) : "",
          tag("itunes:type", "episodic"),
          tag("podcast:locked", "no"),
          tag("podcast:guid", p.guid),
          tag("podcast:medium", "podcast"),
        ]
      : []),
    ...items.map((i) => itemXml(origin, i, untitled, p)),
  ].join("");
  const ns: Record<string, string> = p
    ? { "xmlns:itunes": NS_ITUNES, "xmlns:podcast": NS_PODCAST }
    : {};
  return `<?xml version="1.0" encoding="UTF-8"?>\n${el(
    "rss",
    { version: "2.0", "xmlns:atom": "http://www.w3.org/2005/Atom", ...ns },
    el("channel", {}, body),
  )}`;
}

/** RSS 2.0 der öffentlichen Gedanken: Text als Beschreibung, kein enclosure; Titel ist der gekürzte Anfang. */
export function notesRssXml(origin: string, site: FeedSite, items: NoteData[]): string {
  const t = createT(site.language);
  const head = (s: string) => ([...s].length > 80 ? `${[...s].slice(0, 79).join("")}…` : s);
  const body = [
    tag("title", `${site.title} – ${t("notes.title")}`),
    tag("link", `${origin}/notes`),
    tag("description", site.description || t("seo.siteDescription", { name: site.title })),
    tag("language", site.language),
    el("atom:link", { href: `${origin}/feed/notes.xml`, rel: "self", type: "application/rss+xml" }),
    ...items.map((n) => {
      const url = `${origin}/n/${n.publicId}`;
      return el(
        "item",
        {},
        [
          tag("title", head(n.body.replace(/\s+/g, " "))),
          tag("link", url),
          tag("description", n.body),
          tag("guid", url, { isPermaLink: "true" }),
          tag("pubDate", new Date(n.createdAt).toUTCString()),
        ].join(""),
      );
    }),
  ].join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n${el(
    "rss",
    { version: "2.0", "xmlns:atom": "http://www.w3.org/2005/Atom" },
    el("channel", {}, body),
  )}`;
}
