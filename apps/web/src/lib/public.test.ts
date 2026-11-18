import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MEDIA_TYPES, ratioVar } from "./media.ts";
import {
  SECTION_KEY,
  SECTION_PATH,
  feedPath,
  listUrl,
  playerSources,
  searchApiUrl,
  searchInput,
  searchPageUrl,
  searchState,
  tagPath,
  withCursor,
  reelStep,
  toGridItem,
  toReel,
  type PublicItem,
} from "./public.ts";

const item = (over: Partial<PublicItem> = {}): PublicItem => ({
  publicId: "abcdefghijklmnop",
  type: "image",
  title: "Titel",
  description: null,
  width: 800,
  height: 600,
  durationMs: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  publishedAt: null,
  previewUrl: "https://hy.example.org/api/files/abcdefghijklmnop/thumb",
  ...over,
});

describe("Raster-Seitenverhältnisse", () => {
  it("jeder Typ hat ein Token in tokens.css", () => {
    const css = readFileSync(new URL("../styles/tokens.css", import.meta.url), "utf8");
    for (const t of MEDIA_TYPES) {
      expect(ratioVar(t)).toBe(`var(--ratio-${t})`);
      expect(css).toMatch(new RegExp(`--ratio-${t}:\\s*\\d+ / \\d+;`));
    }
  });
  it("Typ-Navigation deckt alle Typen ab", () => {
    expect(Object.keys(SECTION_PATH)).toEqual([...MEDIA_TYPES]);
    expect(Object.keys(SECTION_KEY)).toEqual([...MEDIA_TYPES]);
  });
});

describe("reelStep", () => {
  it("wechselt in beide Richtungen", () => {
    expect(reelStep(1, 1, 3)).toEqual({ index: 2, edge: null });
    expect(reelStep(1, -1, 3)).toEqual({ index: 0, edge: null });
  });
  it("bricht am Rand nicht um", () => {
    expect(reelStep(0, -1, 3)).toEqual({ index: 0, edge: "first" });
    expect(reelStep(2, 1, 3)).toEqual({ index: 2, edge: "last" });
    expect(reelStep(0, 1, 1)).toEqual({ index: 0, edge: "last" });
  });
});

describe("playerSources", () => {
  const files = [
    { variant: "web", url: "https://hy.example.org/api/files/x/web?exp=1&sig=a" },
    { variant: "poster", url: "https://hy.example.org/api/files/x/poster?exp=1&sig=b" },
    { variant: "cover", url: "https://hy.example.org/api/files/x/cover?exp=1&sig=c" },
  ];
  it("wählt web plus poster bzw. cover je Typ, als Pfad", () => {
    expect(playerSources("video", files)).toEqual({
      src: "/api/files/x/web?exp=1&sig=a",
      poster: "/api/files/x/poster?exp=1&sig=b",
    });
    expect(playerSources("reel", files)?.poster).toContain("/poster");
    expect(playerSources("podcast", files)?.poster).toContain("/cover");
  });
  it("kein Player für Bilder oder ohne web-Datei; Poster darf fehlen", () => {
    expect(playerSources("image", files)).toBeNull();
    expect(playerSources("video", [files[1]!])).toBeNull();
    expect(playerSources("video", [files[0]!])?.poster).toBeNull();
  });
});

describe("Listen-Abbildung", () => {
  it("Vorschau als Pfad, Reels über die öffentliche Datei-Route", () => {
    const g = toGridItem(item({ type: "reel" }));
    expect(g.thumbUrl).toBe("/api/files/abcdefghijklmnop/thumb");
    expect(toReel(g)).toEqual({
      publicId: "abcdefghijklmnop",
      title: "Titel",
      src: "/api/files/abcdefghijklmnop/web",
      poster: "/api/files/abcdefghijklmnop/thumb",
    });
    expect(toGridItem(item({ previewUrl: null })).thumbUrl).toBeNull();
  });
  it("listUrl kodiert den Cursor", () => {
    expect(listUrl("reel")).toBe("/api/public/media?type=reel");
    expect(listUrl("video", "a b&c")).toBe("/api/public/media?type=video&cursor=a+b%26c");
  });
});

describe("Suche", () => {
  it("kürzt auf 100 Zeichen und meldet mehr als 5 Wörter", () => {
    expect(searchInput("  Berge  ")).toEqual({ q: "Berge", truncated: false, hasTerms: true });
    expect(searchInput("a b c d e f").truncated).toBe(true);
    expect(searchInput("a b c d e").truncated).toBe(false);
    const long = searchInput("x".repeat(10_000));
    expect(long.q).toHaveLength(100);
    expect(long.truncated).toBe(true);
  });
  it("nur Leerzeichen und nur Sonderzeichen unterscheiden sich", () => {
    expect(searchInput("   ").q).toBe("");
    expect(searchInput("!!! ???")).toMatchObject({ q: "!!! ???", hasTerms: false });
    expect(searchInput("Große Berge, Äpfel 🍎").hasTerms).toBe(true);
  });
  it("URLs kodieren q und Cursor, auch bei Anführungszeichen", () => {
    expect(searchApiUrl('"><script>')).toBe("/api/public/search?q=%22%3E%3Cscript%3E");
    expect(searchApiUrl("a b", "c&d")).toBe("/api/public/search?q=a+b&cursor=c%26d");
    expect(searchPageUrl("a&b", "de", "c1", 24)).toBe("/search?q=a%26b&cursor=c1&n=24&lang=de");
    expect(searchPageUrl("x", "en")).toBe("/search?q=x&lang=en");
  });
  it("Zustände: idle, noTerms, 429, Fehler, leer, Treffer", () => {
    const ok = { q: "a", hasTerms: true };
    const page = (n: number) => ({
      status: 200,
      data: { items: Array.from({ length: n }, () => item()), nextCursor: null },
    });
    expect(searchState({ q: "", hasTerms: false }, null)).toBe("idle");
    expect(searchState({ q: "!!", hasTerms: false }, null)).toBe("noTerms");
    expect(searchState(ok, { status: 429, data: null })).toBe("rateLimited");
    expect(searchState(ok, { status: 500, data: null })).toBe("error");
    expect(searchState(ok, { status: 0, data: null })).toBe("error");
    expect(searchState(ok, page(0))).toBe("empty");
    expect(searchState(ok, page(2))).toBe("results");
  });
});

describe("Tag- und Sammlungs-Adressen", () => {
  it("Tag-Link kodiert Umlaute und Sonderzeichen", () => {
    expect(tagPath("große-berge")).toBe("/tag/gro%C3%9Fe-berge");
    expect(tagPath("a/b")).toBe("/tag/a%2Fb");
  });
  it("withCursor hängt an mit ? oder &", () => {
    expect(withCursor("", "5")).toBe("?cursor=5");
    expect(withCursor("?q=x", "a b")).toBe("?q=x&cursor=a%20b");
    expect(withCursor("/api/public/tags/x", "c")).toBe("/api/public/tags/x?cursor=c");
  });
});

describe("Autodiscovery pro Seite", () => {
  it("Typ-Seiten zeigen ihren Typ-Feed", () => {
    expect(feedPath({ kind: "type", type: "podcast" })).toBe("/feed/podcasts.xml");
    expect(feedPath({ kind: "type", type: "image" })).toBe("/feed/images.xml");
  });
  it("Sammlung: nur public hat einen Feed, unlisted keinen", () => {
    const pid = "cccccccccccccccc";
    expect(feedPath({ kind: "collection", publicId: pid, visibility: "public" })).toBe(
      `/feed/c-${pid}.xml`,
    );
    expect(feedPath({ kind: "collection", publicId: pid, visibility: "unlisted" })).toBeNull();
    expect(feedPath({ kind: "none" })).toBeNull();
  });
});
