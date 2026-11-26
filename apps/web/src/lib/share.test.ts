import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  COVER_MIN,
  collectionFeedPath,
  coverInfo,
  coverWarning,
  EMBED_SIZE,
  embedCode,
  embedSize,
  policyTightened,
  validateSite,
} from "./share.ts";

describe("embedCode", () => {
  it("Größen je Typ", () => {
    expect(EMBED_SIZE).toEqual({
      video: { width: 640, height: 360 },
      reel: { width: 360, height: 640 },
      image: { width: 640, height: 480 },
      podcast: { width: 640, height: 152 },
    });
    expect(
      embedCode({
        origin: "https://hy.example",
        publicId: "a".repeat(16),
        type: "reel",
        title: "x",
      }),
    ).toBe(
      `<iframe src="https://hy.example/embed/${"a".repeat(16)}" title="x" width="360" height="640" loading="lazy" allowfullscreen></iframe>`,
    );
  });

  it("Größen: Video 16:9, Reel 9:16, Bild im Seitenverhältnis, Podcast Höhe 152", () => {
    expect([0, 1, 2].map((p) => embedSize("video", p as 0 | 1 | 2))).toEqual([
      { width: 480, height: 270 },
      { width: 640, height: 360 },
      { width: 800, height: 450 },
    ]);
    expect(embedSize("reel", 0)).toEqual({ width: 270, height: 480 });
    expect(embedSize("reel", 2)).toEqual({ width: 450, height: 800 });
    expect(embedSize("image", 1, 3 / 2)).toEqual({ width: 640, height: 427 });
    expect(embedSize("image", 1, null)).toEqual({ width: 640, height: 480 });
    expect(embedSize("podcast", 2)).toEqual({ width: 800, height: 152 });
  });

  it("eigene Größe landet im Code", () => {
    const html = embedCode({
      origin: "https://hy.example",
      publicId: "a".repeat(16),
      type: "video",
      title: "x",
      size: embedSize("video", 2),
    });
    expect(html).toContain('width="800" height="450"');
  });

  it("bösartiger Titel bricht aus dem Attribut nicht aus", () => {
    const html = embedCode({
      origin: "https://hy.example",
      publicId: "a".repeat(16),
      type: "video",
      title: `"><script>alert(1)</script> ' onload=x`,
    });
    expect(html).not.toContain("<script");
    expect(html.match(/"/g)).toHaveLength(10); // 5 Attribute, keine fremden Anführungszeichen
    expect(html).toContain('title="&#34;&#62;&#60;script');
  });
});

describe("Cover-Zustand", () => {
  const media = (over: Partial<Parameters<typeof coverInfo>[0]> = {}) => ({
    id: "m1",
    title: null,
    visibility: "public",
    status: "ready",
    width: 3000,
    height: 2000,
    files: [
      { variant: "thumb", url: "https://hy.example/api/files/x/thumb?exp=1&sig=a" },
      { variant: "feed", url: "https://hy.example/api/files/x/feed" },
    ],
    ...over,
  });
  it("ok nur öffentlich, fertig, mit Variante feed und ausreichend groß", () => {
    const ok = coverInfo(media());
    expect(ok.state).toBe("ok");
    expect(ok.thumbUrl).toBe("/api/files/x/thumb?exp=1&sig=a");
    expect(coverWarning(ok)).toBeNull();
  });
  it("Warnungen in der Reihenfolge der Spezifikation", () => {
    expect(coverInfo(media({ visibility: "unlisted" })).state).toBe("notPublic");
    expect(coverInfo(media({ status: "processing" })).state).toBe("notPublic");
    expect(coverInfo(media({ files: [] })).state).toBe("noFeedVariant");
    expect(coverInfo(media({ width: COVER_MIN - 1, height: 5000 })).state).toBe("small");
    expect(coverInfo(media({ width: COVER_MIN, height: COVER_MIN })).state).toBe("ok");
    // privat schlägt "Variante fehlt" und "zu klein"
    expect(
      coverInfo(media({ visibility: "private", files: [], width: 10, height: 10 })).state,
    ).toBe("notPublic");
  });
  it("kein Cover und jeder Zustand haben einen Text", () => {
    expect(coverWarning(null)).toBe("share.coverMissing");
    expect(coverWarning(coverInfo(media({ files: [] })))).toBe("share.coverNoFeed");
    expect(coverWarning(coverInfo(media({ visibility: "private" })))).toBe("share.coverNotPublic");
    expect(coverWarning(coverInfo(media({ width: 100 })))).toBe("share.coverSmall");
  });
});

describe("Show-Daten", () => {
  it("Grenzen wie PUT /api/settings/site (200 / 5000 / 200), Name Pflicht", () => {
    expect(validateSite({ title: " ", description: "", author: "" }).title?.key).toBe(
      "share.errorTitleRequired",
    );
    expect(
      validateSite({
        title: "a".repeat(200),
        description: "b".repeat(5000),
        author: "c".repeat(200),
      }),
    ).toEqual({});
    const e = validateSite({
      title: "a".repeat(201),
      description: "b".repeat(5001),
      author: "c".repeat(201),
    });
    expect(e.title?.params?.max).toBe(200);
    expect(e.description?.params?.max).toBe(5000);
    expect(e.author?.params?.max).toBe(200);
  });
  it("Richtlinie: Hinweis nur bei restriktiverem Wechsel", () => {
    expect(policyTightened("any", "list")).toBe(true);
    expect(policyTightened("any", "off")).toBe(true);
    expect(policyTightened("list", "off")).toBe(true);
    expect(policyTightened("off", "any")).toBe(false);
    expect(policyTightened("list", "list")).toBe(false);
  });
  it("19 Kategorien mit eindeutigem Wert, Sammlungs-Feed-Pfad", () => {
    expect(new Set(CATEGORIES.map(([v]) => v)).size).toBe(19);
    expect(collectionFeedPath("abcdefghijklmnop")).toBe("/feed/c-abcdefghijklmnop.xml");
  });
});
