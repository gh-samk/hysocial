import { describe, expect, it } from "vitest";
import { detailToEntry, imageRatio, toStream, type StreamEntry } from "./stream.ts";

const media = (over: Partial<Extract<StreamEntry, { kind: "media" }>> = {}): StreamEntry => ({
  kind: "media",
  publicId: "abcdefghijklmnop",
  type: "reel",
  title: "T",
  description: "",
  width: null,
  height: null,
  durationMs: 9000,
  createdAt: "2026-01-01T00:00:00.000Z",
  publishedAt: null,
  urls: {
    play: "https://hy.example.org/api/files/abcdefghijklmnop/web",
    poster: "https://hy.example.org/api/files/abcdefghijklmnop/poster",
  },
  ...over,
});

describe("toStream", () => {
  it("Reel: Pfade statt Adressen, Datum, Tags, leere Beschreibung wird null", () => {
    expect(toStream(media({ tags: ["a"], publishedAt: "2026-02-02T00:00:00.000Z" }))).toEqual({
      id: "abcdefghijklmnop",
      date: "2026-02-02T00:00:00.000Z",
      type: "reel",
      title: "T",
      description: null,
      tags: ["a"],
      src: "/api/files/abcdefghijklmnop/web",
      poster: "/api/files/abcdefghijklmnop/poster",
      durationMs: 9000,
    });
  });
  it("Podcast: aufgelöstes Cover, fehlendes Cover bleibt null", () => {
    const p = media({ type: "podcast", coverUrl: "https://x.example/api/files/c/thumb?a=1" });
    expect(toStream(p)).toMatchObject({ type: "podcast", coverUrl: "/api/files/c/thumb?a=1" });
    expect(toStream(media({ type: "podcast" }))).toMatchObject({ coverUrl: null });
  });
  it("Bild braucht display, Video braucht play; sonst fällt der Eintrag weg", () => {
    expect(toStream(media({ type: "image", urls: {} }))).toBeNull();
    expect(
      toStream(media({ type: "image", urls: { display: "https://x.example/d" } })),
    ).toMatchObject({ type: "image", src: "/d" });
    expect(toStream(media({ type: "video", urls: {} }))).toBeNull();
  });
  it("Gedanke", () => {
    expect(toStream({ kind: "note", publicId: "n", body: "Hallo", createdAt: "d" })).toEqual({
      id: "n",
      date: "d",
      type: "note",
      text: "Hallo",
    });
  });
});

describe("imageRatio", () => {
  it("Breite durch Höhe, ohne Maße 4:3", () => {
    expect(imageRatio(1600, 900)).toBeCloseTo(16 / 9);
    expect(imageRatio(900, 1600)).toBeCloseTo(9 / 16);
    expect(imageRatio(null, 100)).toBeCloseTo(4 / 3);
    expect(imageRatio(0, 0)).toBeCloseTo(4 / 3);
  });
});

describe("detailToEntry", () => {
  const d = {
    publicId: "abcdefghijklmnop",
    type: "video" as const,
    title: "T",
    description: "D",
    width: 854,
    height: 480,
    durationMs: 5000,
    createdAt: "2026-01-01T00:00:00.000Z",
    publishedAt: null,
    tags: ["a"],
    files: [
      { variant: "web", url: "https://x.example/api/files/abcdefghijklmnop/web" },
      { variant: "poster", url: "https://x.example/api/files/abcdefghijklmnop/poster" },
    ],
  };
  it("Einzelbeitrag wird zur Feed-Karte: Quelle, Poster, Tags", () => {
    expect(toStream(detailToEntry(d))).toMatchObject({
      type: "video",
      src: "/api/files/abcdefghijklmnop/web",
      poster: "/api/files/abcdefghijklmnop/poster",
      tags: ["a"],
    });
  });
  it("ohne Datei der Art fällt der Beitrag weg", () => {
    expect(toStream(detailToEntry({ ...d, files: [] }))).toBeNull();
    expect(toStream(detailToEntry({ ...d, type: "image", files: d.files }))).toBeNull();
  });
});
