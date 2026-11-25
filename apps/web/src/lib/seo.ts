import type { Key } from "@hysocial/i18n";
import type { Visibility } from "./media.ts";
import type { PublicDetail } from "./public.ts";

export type Tr = (key: Key, params?: Record<string, string | number>) => string;
export type SeoMedia = Pick<
  PublicDetail,
  | "publicId"
  | "type"
  | "title"
  | "description"
  | "visibility"
  | "width"
  | "height"
  | "durationMs"
  | "createdAt"
  | "publishedAt"
  | "files"
>;
/** origin kommt aus APP_URL, nie aus dem Host-Header. */
export type SeoCtx = { origin: string; t: Tr; siteName: string };
export type MetaTag = ["name" | "property", string, string];

export const SITEMAP_MAX = 50_000;
const IMAGE_VARIANT = {
  image: "display",
  reel: "poster",
  video: "poster",
  podcast: "cover",
} as const;
const OG_TYPE = {
  image: "website",
  reel: "video.other",
  video: "video.other",
  podcast: "music.song",
};
const LD_TYPE = {
  image: "ImageObject",
  reel: "VideoObject",
  video: "VideoObject",
  podcast: "AudioObject",
};

/** Nur öffentliche Beiträge dürfen in Suchmaschinen; null = keine Einschränkung. */
export const robotsMeta = (v: Visibility): string | null =>
  v === "public" ? null : "noindex,nofollow";

const fileUrl = (ctx: SeoCtx, pid: string, variant: string) =>
  `${ctx.origin}/api/files/${pid}/${variant}`;
const postUrl = (ctx: SeoCtx, pid: string) => `${ctx.origin}/p/${pid}`;
/** Kanonische URL nur für öffentliche Beiträge; unlisted/password bleiben bei noindex ohne canonical. */
export const canonicalUrl = (m: SeoMedia, ctx: SeoCtx): string | null =>
  m.visibility === "public" ? postUrl(ctx, m.publicId) : null;
const hasVariant = (m: SeoMedia, v: string) => m.files.some((f) => f.variant === v);
const title = (m: SeoMedia, ctx: SeoCtx) => m.title?.trim() || ctx.t("media.untitled");
const summary = (m: SeoMedia, ctx: SeoCtx) =>
  [...(m.description?.trim() ?? "")].slice(0, 160).join("") ||
  ctx.t("seo.siteDescription", { name: ctx.siteName });

/** Vorschau-Tags je Sichtbarkeit: public voll, unlisted mit Titel und Bild, password generisch, private nichts. */
export function ogTags(m: SeoMedia, ctx: SeoCtx): MetaTag[] {
  if (m.visibility === "private") return [];
  const locked = m.visibility === "password";
  const name = locked ? ctx.t("seo.passwordTitle") : title(m, ctx);
  const heading = locked ? name : ctx.t("seo.titleTemplate", { title: name, site: ctx.siteName });
  const description = locked ? ctx.t("seo.passwordDescription") : summary(m, ctx);
  const variant = IMAGE_VARIANT[m.type];
  const image = !locked && hasVariant(m, variant) ? fileUrl(ctx, m.publicId, variant) : null;
  return [
    ["name", "description", description],
    ["property", "og:site_name", ctx.siteName],
    ["property", "og:title", heading],
    ["property", "og:description", description],
    ["property", "og:url", postUrl(ctx, m.publicId)],
    ["property", "og:type", locked ? "website" : OG_TYPE[m.type]],
    ["name", "twitter:card", image ? "summary_large_image" : "summary"],
    ...(image
      ? ([
          ["property", "og:image", image],
          ["property", "og:image:alt", ctx.t("seo.ogImageAlt", { title: name })],
        ] satisfies MetaTag[])
      : []),
  ];
}

/** ISO-8601-Dauer für schema.org. */
export function isoDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `PT${Math.floor(s / 3600)}H${Math.floor((s % 3600) / 60)}M${s % 60}S`;
}

/** JSON-LD nur für öffentliche Beiträge; als Text für <script>, gegen den Ausbruch per "</script>" escaped. */
export function jsonLd(m: SeoMedia, ctx: SeoCtx): string | null {
  if (m.visibility !== "public") return null;
  const main = m.type === "image" ? "display" : "web";
  const thumb = IMAGE_VARIANT[m.type];
  const data = {
    "@context": "https://schema.org",
    "@type": LD_TYPE[m.type],
    name: title(m, ctx),
    description: summary(m, ctx),
    url: postUrl(ctx, m.publicId),
    uploadDate: m.publishedAt ?? m.createdAt,
    ...(hasVariant(m, main) && { contentUrl: fileUrl(ctx, m.publicId, main) }),
    ...(m.type !== "podcast" &&
      hasVariant(m, thumb) && {
        thumbnailUrl: fileUrl(ctx, m.publicId, thumb),
      }),
    ...(m.type !== "image" && m.durationMs !== null && { duration: isoDuration(m.durationMs) }),
    ...(m.type !== "podcast" && m.width && m.height && { width: m.width, height: m.height }),
  };
  return ldText(data);
}

/** JSON für <script type="application/ld+json">, gegen den Ausbruch per "</script>" escaped. */
const ldText = (data: object) =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

export type SeoNote = {
  publicId: string;
  body: string;
  createdAt: string;
  visibility: "public" | "unlisted";
};

const cut = (s: string, n: number) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return [...flat].length > n ? `${[...flat].slice(0, n - 1).join("")}…` : flat;
};

/** Gedanke: public indexierbar mit canonical und JSON-LD (SocialMediaPosting); unlisted noindex ohne canonical und ohne JSON-LD; Vorschau-Tags in beiden Fällen. */
export function noteSeo(
  n: SeoNote,
  ctx: SeoCtx,
): { noindex: boolean; canonical: string | null; tags: MetaTag[]; jsonLd: string | null } {
  const url = `${ctx.origin}/n/${n.publicId}`;
  const isPublic = n.visibility === "public";
  return {
    noindex: !isPublic,
    canonical: isPublic ? url : null,
    tags: [
      ["name", "description", cut(n.body, 160)],
      ["property", "og:site_name", ctx.siteName],
      [
        "property",
        "og:title",
        ctx.t("seo.titleTemplate", { title: cut(n.body, 70), site: ctx.siteName }),
      ],
      ["property", "og:description", cut(n.body, 160)],
      ["property", "og:url", url],
      ["property", "og:type", "article"],
      ["name", "twitter:card", "summary"],
    ],
    jsonLd: isPublic
      ? ldText({
          "@context": "https://schema.org",
          "@type": "SocialMediaPosting",
          headline: cut(n.body, 110),
          articleBody: n.body,
          url,
          datePublished: n.createdAt,
          author: { "@type": "Person", name: ctx.siteName },
        })
      : null,
  };
}

export type SeoCollection = {
  publicId: string;
  title: string;
  description: string;
  visibility: "public" | "unlisted";
};

/** Sammlung: public indexierbar mit canonical; unlisted noindex ohne canonical; Vorschau-Tags in beiden Fällen (Link-Vorschau). */
export function collectionSeo(
  c: SeoCollection,
  ctx: SeoCtx,
): { noindex: boolean; canonical: string | null; tags: MetaTag[] } {
  const url = `${ctx.origin}/c/${c.publicId}`;
  const description =
    [...c.description.trim()].slice(0, 160).join("") ||
    ctx.t("collection.seoDescription", { title: c.title, site: ctx.siteName });
  return {
    noindex: c.visibility !== "public",
    canonical: c.visibility === "public" ? url : null,
    tags: [
      ["name", "description", description],
      ["property", "og:site_name", ctx.siteName],
      ["property", "og:title", ctx.t("seo.titleTemplate", { title: c.title, site: ctx.siteName })],
      ["property", "og:description", description],
      ["property", "og:url", url],
      ["property", "og:type", "website"],
      ["name", "twitter:card", "summary"],
    ],
  };
}

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Sitemap aus Einträgen, die die öffentliche Liste lieferte (nur public und ready).
 * Bis SITEMAP_MAX eine Datei; darüber ohne page ein Index, mit page (ab 1) ein Abschnitt; null = unbekannter Abschnitt.
 */
export function sitemapXml(
  origin: string,
  items: { publicId: string; publishedAt: string | null; createdAt: string }[],
  page?: number,
  /** Nur öffentliche Sammlungen (die API liefert keine anderen); stehen vor den Beiträgen, ohne lastmod. */
  collections: { publicId: string }[] = [],
  /** Nur öffentliche Gedanken (die API liefert keine anderen, höchstens die neuesten 50). */
  notes: { publicId: string; createdAt: string }[] = [],
): string | null {
  const entries = [
    ...collections.map((c) => ({ path: `/c/${c.publicId}`, lastmod: null })),
    ...notes.map((n) => ({ path: `/n/${n.publicId}`, lastmod: n.createdAt })),
    ...items.map((i) => ({ path: `/p/${i.publicId}`, lastmod: i.publishedAt ?? i.createdAt })),
  ];
  const head = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const parts = Math.ceil(entries.length / SITEMAP_MAX);
  if (parts > 1 && page === undefined)
    return `${head}<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${Array.from(
      { length: parts },
      (_, i) => `<sitemap><loc>${xml(`${origin}/sitemap.xml?page=${i + 1}`)}</loc></sitemap>`,
    ).join("")}</sitemapindex>`;
  const n = page ?? 1;
  if (!Number.isInteger(n) || n < 1 || n > Math.max(parts, 1)) return null;
  const slice = entries.slice((n - 1) * SITEMAP_MAX, n * SITEMAP_MAX);
  return `${head}<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${slice
    .map(
      (e) =>
        `<url><loc>${xml(`${origin}${e.path}`)}</loc>${e.lastmod ? `<lastmod>${xml(e.lastmod)}</lastmod>` : ""}</url>`,
    )
    .join("")}</urlset>`;
}

export const robotsTxt = (origin: string) =>
  `User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /search\nDisallow: /embed/\n\nSitemap: ${origin}/sitemap.xml\n`;
