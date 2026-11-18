import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MEDIA_TYPES, ratioVar } from "./media.ts";
import {
  SECTION_KEY,
  SECTION_PATH,
  listUrl,
  playerSources,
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
