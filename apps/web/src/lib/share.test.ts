import { describe, expect, it } from "vitest";
import { EMBED_SIZE, embedCode } from "./share.ts";

describe("embedCode", () => {
  it("Größen je Typ", () => {
    expect(EMBED_SIZE).toEqual({
      video: { width: 560, height: 315 },
      reel: { width: 315, height: 560 },
      image: { width: 560, height: 420 },
      podcast: { width: 560, height: 200 },
    });
    expect(
      embedCode({
        origin: "https://hy.example",
        publicId: "a".repeat(16),
        type: "reel",
        title: "x",
      }),
    ).toBe(
      `<iframe src="https://hy.example/embed/${"a".repeat(16)}" title="x" width="315" height="560" loading="lazy" allowfullscreen></iframe>`,
    );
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
