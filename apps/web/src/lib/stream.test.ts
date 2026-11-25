import { describe, expect, it } from "vitest";
import { toBlocks, toStream, type StreamEntry, type StreamItem } from "./stream.ts";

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

describe("toBlocks", () => {
  const it_ = (type: StreamItem["type"], id: string) => ({ id, type }) as unknown as StreamItem;
  it("Reels sind Folien, alles dazwischen ein Stapel", () => {
    const blocks = toBlocks([
      it_("video", "1"),
      it_("image", "2"),
      it_("reel", "3"),
      it_("note", "4"),
      it_("reel", "5"),
      it_("reel", "6"),
    ]);
    expect(
      blocks.map((b) =>
        b.kind === "slide" ? `s${b.item.id}` : `k${b.items.map((i) => i.id).join("")}`,
      ),
    ).toEqual(["k12", "s3", "k4", "s5", "s6"]);
  });
  it("leer bleibt leer", () => expect(toBlocks([])).toEqual([]));
});
