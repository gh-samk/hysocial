import { describe, expect, it } from "vitest";
import { createT } from "@hysocial/i18n";
import {
  SITEMAP_MAX,
  canonicalUrl,
  collectionSeo,
  isoDuration,
  noteSeo,
  jsonLd,
  ogTags,
  robotsMeta,
  robotsTxt,
  sitemapXml,
  type SeoMedia,
} from "./seo.ts";
import type { Visibility } from "./media.ts";

const t = createT("de");
const ctx = { origin: "https://hy.example.org", t, siteName: "HySocial" };
const files = (...v: string[]) =>
  v.map((variant) => ({
    variant,
    mime: "x",
    width: null,
    height: null,
    url: `https://x/${variant}`,
  }));
const media = (over: Partial<SeoMedia> = {}): SeoMedia => ({
  publicId: "abcdefghijklmnop",
  type: "image",
  title: "Sonnenuntergang",
  description: "Abends am See",
  visibility: "public",
  width: 1600,
  height: 1200,
  durationMs: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  publishedAt: "2026-01-02T00:00:00.000Z",
  files: files("display", "thumb"),
  ...over,
});
const get = (tags: ReturnType<typeof ogTags>, key: string) => tags.find((x) => x[1] === key)?.[2];

describe("ogTags je Sichtbarkeit", () => {
  it("public: voller Satz mit Bild und twitter:card", () => {
    const tags = ogTags(media(), ctx);
    expect(get(tags, "og:title")).toBe("Sonnenuntergang · HySocial");
    expect(get(tags, "og:description")).toBe("Abends am See");
    expect(get(tags, "og:url")).toBe("https://hy.example.org/p/abcdefghijklmnop");
    expect(get(tags, "og:type")).toBe("website");
    expect(get(tags, "og:image")).toBe("https://hy.example.org/api/files/abcdefghijklmnop/display");
    expect(get(tags, "og:image:alt")).toBe("Vorschaubild zu Sonnenuntergang");
    expect(get(tags, "twitter:card")).toBe("summary_large_image");
  });
  it("Typen wählen Bildvariante und og:type; ohne Datei kein Bild", () => {
    const video = ogTags(media({ type: "video", files: files("web", "poster") }), ctx);
    expect(get(video, "og:type")).toBe("video.other");
    expect(get(video, "og:image")).toContain("/poster");
    const podcast = ogTags(media({ type: "podcast", files: files("web", "cover") }), ctx);
    expect(get(podcast, "og:image")).toContain("/cover");
    const bare = ogTags(media({ files: [] }), ctx);
    expect(get(bare, "og:image")).toBeUndefined();
    expect(get(bare, "twitter:card")).toBe("summary");
  });
  it("Beschreibung: erste 160 Zeichen, sonst Seitenbeschreibung", () => {
    expect(
      get(ogTags(media({ description: "x".repeat(300) }), ctx), "og:description"),
    ).toHaveLength(160);
    expect(get(ogTags(media({ description: null }), ctx), "og:description")).toContain("HySocial");
  });
  it("unlisted: Titel und Bild", () => {
    const tags = ogTags(media({ visibility: "unlisted" }), ctx);
    expect(get(tags, "og:title")).toContain("Sonnenuntergang");
    expect(get(tags, "og:image")).toBeDefined();
  });
  it("password: nur generische Vorschau, nichts vom Beitrag", () => {
    const tags = ogTags(media({ visibility: "password" }), ctx);
    expect(JSON.stringify(tags)).not.toContain("Sonnenuntergang");
    expect(JSON.stringify(tags)).not.toContain("See");
    expect(get(tags, "og:title")).toBe("Geschützter Beitrag");
    expect(get(tags, "og:image")).toBeUndefined();
  });
  it("private: keine Tags, kein JSON-LD", () => {
    expect(ogTags(media({ visibility: "private" }), ctx)).toEqual([]);
    expect(jsonLd(media({ visibility: "private" }), ctx)).toBeNull();
  });
});

describe("robotsMeta und JSON-LD", () => {
  it("nur public ist indexierbar", () => {
    const v: Visibility[] = ["public", "unlisted", "password", "private"];
    expect(v.map(robotsMeta)).toEqual([
      null,
      "noindex,nofollow",
      "noindex,nofollow",
      "noindex,nofollow",
    ]);
    expect(jsonLd(media({ visibility: "unlisted" }), ctx)).toBeNull();
    expect(jsonLd(media({ visibility: "password" }), ctx)).toBeNull();
  });
  it("Typ je Medium mit Dauer und URLs aus APP_URL", () => {
    const img = JSON.parse(jsonLd(media(), ctx)!);
    expect(img["@type"]).toBe("ImageObject");
    expect(img.contentUrl).toBe("https://hy.example.org/api/files/abcdefghijklmnop/display");
    const vid = JSON.parse(
      jsonLd(media({ type: "reel", durationMs: 3_725_000, files: files("web", "poster") }), ctx)!,
    );
    expect(vid["@type"]).toBe("VideoObject");
    expect(vid.duration).toBe("PT1H2M5S");
    const aud = JSON.parse(
      jsonLd(media({ type: "podcast", durationMs: 90_000, files: files("web", "cover") }), ctx)!,
    );
    expect(aud["@type"]).toBe("AudioObject");
    expect(isoDuration(0)).toBe("PT0H0M0S");
  });
  it("bösartiger Titel bricht nicht aus dem script-Element aus", () => {
    const evil = "</script><script>alert(1)</script> ";
    const out = jsonLd(media({ title: evil, description: evil }), ctx)!;
    expect(out).not.toMatch(/<\/script/i);
    expect(out).not.toContain("<");
    expect(out).not.toContain(" ");
    expect(JSON.parse(out).name).toBe(evil.trim());
  });
});

describe("canonicalUrl", () => {
  it("public: aus APP_URL (nicht aus dem Host); unlisted/password/private: keiner", () => {
    expect(canonicalUrl(media(), ctx)).toBe("https://hy.example.org/p/abcdefghijklmnop");
    for (const v of ["unlisted", "password", "private"] as const)
      expect(canonicalUrl(media({ visibility: v }), ctx)).toBeNull();
  });
});

describe("sitemapXml", () => {
  const items = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      publicId: `id${i}`,
      publishedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
  it("enthält Beitrags-URLs aus APP_URL und escaped Sonderzeichen", () => {
    const xml = sitemapXml("https://hy.example.org", [
      { publicId: 'a&"<', publishedAt: null, createdAt: "2026-01-01" },
    ])!;
    expect(xml).toContain("<loc>https://hy.example.org/p/a&#38;&#34;&#60;</loc>");
  });
  it("lastmod: published_at, sonst created_at", () => {
    const xml = sitemapXml("https://o", [
      { publicId: "a", publishedAt: "2026-02-02T00:00:00.000Z", createdAt: "2026-01-01" },
      { publicId: "b", publishedAt: null, createdAt: "2026-01-01" },
    ])!;
    expect(xml).toContain("<lastmod>2026-02-02T00:00:00.000Z</lastmod>");
    expect(xml).toContain("<lastmod>2026-01-01</lastmod>");
  });
  it("teilt oberhalb der Grenze in Index und Abschnitte", () => {
    const all = items(SITEMAP_MAX + 1);
    expect(sitemapXml("https://o", all)).toContain("<loc>https://o/sitemap.xml?page=2</loc>");
    expect(sitemapXml("https://o", all, 2)!.match(/<url>/g)).toHaveLength(1);
    expect(sitemapXml("https://o", all, 3)).toBeNull();
    expect(sitemapXml("https://o", items(3), 2)).toBeNull();
    expect(sitemapXml("https://o", items(0))).toContain("<urlset");
  });
});

describe("robotsTxt", () => {
  it("sperrt /admin und /api/ und nennt die Sitemap", () => {
    const txt = robotsTxt("https://hy.example.org");
    expect(txt).toContain("Disallow: /admin\n");
    expect(txt).toContain("Disallow: /api/\n");
    expect(txt).toContain("Disallow: /search\n");
    expect(txt).toContain("Disallow: /embed/\n");
    expect(txt).toContain("Sitemap: https://hy.example.org/sitemap.xml");
  });
});

describe("Sammlungen im SEO", () => {
  const col = (visibility: "public" | "unlisted") => ({
    publicId: "cccccccccccccccc",
    title: 'Reise "Nord"',
    description: "",
    visibility,
  });
  it("public: indexierbar, canonical und Vorschau-Tags", () => {
    const s = collectionSeo(col("public"), ctx);
    expect(s.noindex).toBe(false);
    expect(s.canonical).toBe("https://hy.example.org/c/cccccccccccccccc");
    expect(s.tags).toContainEqual([
      "property",
      "og:url",
      "https://hy.example.org/c/cccccccccccccccc",
    ]);
    expect(s.tags).toContainEqual(["property", "og:title", 'Reise "Nord" · HySocial']);
    expect(s.tags.find((x) => x[1] === "description")![2]).toContain("Reise");
  });
  it("unlisted: noindex, kein canonical, Vorschau bleibt", () => {
    const s = collectionSeo(col("unlisted"), ctx);
    expect(s.noindex).toBe(true);
    expect(s.canonical).toBeNull();
    expect(s.tags.some((x) => x[1] === "og:title")).toBe(true);
  });
  it("Beschreibung auf 160 Zeichen gekürzt", () => {
    const s = collectionSeo({ ...col("public"), description: "ä".repeat(300) }, ctx);
    expect(s.tags.find((x) => x[1] === "description")![2]).toHaveLength(160);
  });
  it("Sitemap: Sammlungen ohne lastmod vor den Beiträgen", () => {
    const xml = sitemapXml("https://o", [], undefined, [{ publicId: "cccccccccccccccc" }])!;
    expect(xml).toContain("<url><loc>https://o/c/cccccccccccccccc</loc></url>");
    expect(xml).not.toContain("lastmod");
  });
});

describe("Gedanken im SEO", () => {
  const n = (visibility: "public" | "unlisted", body = "Hallo </script> Welt") => ({
    publicId: "abcdefghijklmnop",
    body,
    createdAt: "2026-02-01T10:00:00.000Z",
    visibility,
  });
  it("public: indexierbar, canonical und JSON-LD SocialMediaPosting ohne Ausbruch aus dem Script", () => {
    const s = noteSeo(n("public"), ctx);
    expect(s.noindex).toBe(false);
    expect(s.canonical).toBe("https://hy.example.org/n/abcdefghijklmnop");
    expect(s.jsonLd).toContain('"@type":"SocialMediaPosting"');
    expect(s.jsonLd).not.toContain("</script>");
    expect(JSON.parse(s.jsonLd!).articleBody).toBe("Hallo </script> Welt");
  });
  it("unlisted: noindex, kein canonical, kein JSON-LD, Vorschau bleibt", () => {
    const s = noteSeo(n("unlisted"), ctx);
    expect([s.noindex, s.canonical, s.jsonLd]).toEqual([true, null, null]);
    expect(s.tags.some(([, k]) => k === "og:url")).toBe(true);
  });
  it("kürzt die Beschreibung auf 160 Zeichen nach Codepunkten", () => {
    const d = noteSeo(n("public", "😀".repeat(200)), ctx).tags.find(
      ([, k]) => k === "description",
    )!;
    expect([...d[2]].length).toBe(160);
  });
  it("Sitemap enthält Gedanken mit lastmod", () => {
    const xml = sitemapXml(
      "https://hy.example.org",
      [],
      undefined,
      [],
      [{ publicId: "nnnnnnnnnnnnnnnn", createdAt: "2026-02-01T10:00:00.000Z" }],
    )!;
    expect(xml).toContain("<loc>https://hy.example.org/n/nnnnnnnnnnnnnnnn</loc>");
    expect(xml).toContain("<lastmod>2026-02-01T10:00:00.000Z</lastmod>");
  });
});
