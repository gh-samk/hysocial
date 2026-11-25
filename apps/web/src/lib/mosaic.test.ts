import { describe, expect, it } from "vitest";
import {
  NOTE_WIDE_FROM,
  feedApiUrl,
  filterChips,
  isFilter,
  tileHref,
  tileRatio,
  toTile,
  type FeedEntry,
} from "./mosaic.ts";

const media = (over: Partial<Extract<FeedEntry, { kind: "media" }>> = {}): FeedEntry => ({
  kind: "media",
  publicId: "abc",
  type: "image",
  title: "T",
  durationMs: null,
  previewUrl: "https://example.org/api/files/abc/thumb",
  ...over,
});

describe("Mosaik-Seitenverhältnisse", () => {
  it("fest je Typ, nie aus den Maßen der Quelle", () => {
    expect(tileRatio({ type: "reel", text: null })).toBeCloseTo(9 / 16);
    expect(tileRatio({ type: "video", text: null })).toBeCloseTo(16 / 9);
    expect(tileRatio({ type: "image", text: null })).toBe(1);
    expect(tileRatio({ type: "podcast", text: null })).toBe(1);
  });

  it("Gedanke: bis 70 Zeichen quadratisch, ab 71 breit; Emoji zählt als ein Zeichen", () => {
    expect(tileRatio({ type: "note", text: "a".repeat(NOTE_WIDE_FROM - 1) })).toBe(1);
    expect(tileRatio({ type: "note", text: "a".repeat(NOTE_WIDE_FROM) })).toBe(2);
    expect(tileRatio({ type: "note", text: "😀".repeat(NOTE_WIDE_FROM - 1) })).toBe(1);
    expect(tileRatio({ type: "note", text: null })).toBe(1);
  });
});

describe("Kacheln aus der Feed-Antwort", () => {
  it("Medien: Vorschau als Pfad ohne Ursprung, Dauer und Titel bleiben", () => {
    expect(toTile(media({ type: "reel", durationMs: 5000 }))).toEqual({
      id: "abc",
      type: "reel",
      title: "T",
      thumbUrl: "/api/files/abc/thumb",
      durationMs: 5000,
      text: null,
    });
    expect(toTile(media({ previewUrl: null })).thumbUrl).toBeNull();
  });

  it("Gedanke: Text statt Bild", () => {
    expect(toTile({ kind: "note", publicId: "n1", body: "Hallo" })).toMatchObject({
      id: "n1",
      type: "note",
      thumbUrl: null,
      text: "Hallo",
    });
  });

  it("Kachel öffnet den Feed an ihrer Stelle", () => {
    expect(tileHref({ id: "abc", type: "image" }, "de")).toBe("/feed?start=abc&lang=de");
    expect(tileHref({ id: "abc", type: "note" }, "de")).toBe("/n/abc?lang=de");
  });
});

describe("Filter", () => {
  it("API-Adresse: alles ohne types, sonst genau ein Typ; Cursor wird escaped", () => {
    expect(feedApiUrl("all")).toBe("/api/public/feed");
    expect(feedApiUrl("reel")).toBe("/api/public/feed?types=reel");
    expect(feedApiUrl("note", "a b")).toBe("/api/public/feed?types=note&cursor=a+b");
    expect(feedApiUrl("all", "x")).toBe("/api/public/feed?cursor=x");
    expect(feedApiUrl("reel", null, "p1")).toBe("/api/public/feed?types=reel&around=p1");
  });

  it("Gedanken-Chip nur bei aktivem Bereich, Reihenfolge laut Spezifikation", () => {
    expect(filterChips(false).map((c) => c.key)).toEqual([
      "all",
      "image",
      "reel",
      "video",
      "podcast",
    ]);
    expect(filterChips(true).map((c) => c.key)).toEqual([
      "all",
      "image",
      "reel",
      "video",
      "podcast",
      "note",
    ]);
  });

  it("erkennt nur bekannte Filter", () => {
    expect(["all", "image", "note", "podcast"].every(isFilter)).toBe(true);
    expect(isFilter("audio")).toBe(false);
    expect(isFilter(undefined)).toBe(false);
  });
});
