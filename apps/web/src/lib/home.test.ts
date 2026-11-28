import { describe, expect, it } from "vitest";
import { cardHref, feedApiUrl, filterChips, isFilter, toCard } from "./home.ts";
import type { StreamEntry } from "./stream.ts";

const media = (over: Partial<Extract<StreamEntry, { kind: "media" }>> = {}): StreamEntry => ({
  kind: "media",
  publicId: "abc",
  type: "image",
  title: "T",
  description: null,
  width: 1200,
  height: 800,
  durationMs: null,
  createdAt: "2026-01-01T00:00:00Z",
  publishedAt: null,
  previewUrl: "https://e.org/api/files/abc/thumb",
  urls: {
    display: "https://e.org/api/files/abc/display",
    poster: "https://e.org/api/files/abc/poster",
  },
  ...over,
});

describe("Filter und Feed-Adresse", () => {
  it("feedApiUrl: Filter als ?types=, Alles ohne Parameter", () => {
    expect(feedApiUrl("all")).toBe("/api/public/feed");
    expect(feedApiUrl("reel", "c 1")).toBe("/api/public/feed?types=reel&cursor=c+1");
    expect(feedApiUrl("all", null, "id1")).toBe("/api/public/feed?around=id1");
  });
  it("isFilter nimmt nur bekannte Filter", () => {
    expect(isFilter("note")).toBe(true);
    expect(isFilter("podcast")).toBe(true);
    expect(isFilter("gif")).toBe(false);
  });
  it("filterChips: Alles plus eingeschaltete Medienarten (ohne Tweets) in fester Reihenfolge", () => {
    const keys = filterChips({
      image: true,
      reel: false,
      video: true,
      podcast: false,
      note: true,
    }).map((c) => c.key);
    expect(keys).toEqual(["all", "image", "video"]);
  });
});

describe("Karten der Reihen", () => {
  it("Bild: Verhältnis aus den Maßen, Anzeige-Variante; ohne Datei entfällt es", () => {
    expect(toCard(media())).toMatchObject({
      type: "image",
      ratio: 1.5,
      thumb: "/api/files/abc/display",
    });
    expect(toCard(media({ urls: {} }))).toBeNull();
    expect(toCard(media({ width: null }))?.ratio).toBeCloseTo(4 / 3);
  });
  it("Reel und Video nehmen das Titelbild, Podcast das Cover, Tweet den Text", () => {
    expect(toCard(media({ type: "reel" }))?.thumb).toBe("/api/files/abc/poster");
    expect(
      toCard(media({ type: "podcast", coverUrl: "https://e.org/api/files/c/feed" }))?.thumb,
    ).toBe("/api/files/c/feed");
    expect(
      toCard({ kind: "note", publicId: "n1", body: "Hallo", createdAt: "2026-01-01T00:00:00Z" }),
    ).toMatchObject({ type: "note", text: "Hallo", thumb: null });
  });
  it("Links: Bild und Tweet Einzelseite, Reel und Video Feed an der Stelle, Podcast die Podcast-Seite", () => {
    expect(cardHref({ id: "a", type: "image" }, "de")).toBe("/p/a?lang=de");
    expect(cardHref({ id: "a", type: "note" }, "en")).toBe("/n/a?lang=en");
    expect(cardHref({ id: "a", type: "reel" }, "de")).toBe("/reels?start=a&lang=de");
    expect(cardHref({ id: "a", type: "video" }, "de")).toBe("/videos?start=a&lang=de");
    expect(cardHref({ id: "a", type: "podcast" }, "de")).toBe("/podcast?lang=de");
  });
});
