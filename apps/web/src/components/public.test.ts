import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import MediaGrid from "./MediaGrid.tsx";
import Player from "./Player.tsx";
import { ReelStage } from "./ReelViewer.tsx";
import { createT } from "@hysocial/i18n";
import type { GridItem } from "../lib/public.ts";

const grid = (type: GridItem["type"], over: Partial<GridItem> = {}): GridItem => ({
  publicId: "abcdefghijklmnop",
  type,
  title: "Titel",
  thumbUrl: "/api/files/abcdefghijklmnop/thumb",
  width: 800,
  height: 600,
  durationMs: 65_000,
  ...over,
});
/** Kein autoplay und kein loop irgendwo im Markup; muted nur als Attribut (die Klasse "muted" ist Text-Farbe). */
const bad = (html: string) =>
  /autoplay|loop/i.test(html) || /<(video|audio)\b[^>]*\smuted\b/i.test(html);

describe("gerenderte Komponenten", () => {
  it("Player: nativ, preload none, nie autoplay/loop/muted", () => {
    for (const type of ["video", "reel", "podcast"] as const) {
      const html = renderToStaticMarkup(
        createElement(Player, {
          locale: "de",
          type,
          src: "/f/web",
          poster: "/f/poster",
          title: "T",
          width: 100,
          height: 200,
        }),
      );
      expect(html).toContain(type === "podcast" ? "<audio" : "<video");
      expect(html).toContain('controls=""');
      expect(html).toContain('preload="none"');
      expect(bad(html)).toBe(false);
    }
  });

  it("ReelStage: nativ, preload none, nie autoplay/loop/muted", () => {
    const html = renderToStaticMarkup(
      createElement(ReelStage, {
        t: createT("de"),
        item: { publicId: "x", title: null, src: "/f/web", poster: null },
        fade: false,
      }),
    );
    expect(html).toContain('preload="none"');
    expect(bad(html)).toBe(false);
    expect(html).toContain("Zum Starten tippen");
  });

  it("MediaGrid: Raster und Titel ohne JS, Mehr-laden als Link mit Cursor, kein autoplay", () => {
    const html = renderToStaticMarkup(
      createElement(MediaGrid, {
        locale: "de",
        type: "video",
        items: [grid("video"), grid("video", { publicId: "b", title: null, thumbUrl: null })],
        nextCursor: "c 1",
        section: "Videos",
      }),
    );
    expect(html).toContain('href="/p/abcdefghijklmnop"');
    expect(html).toContain('alt=""');
    expect(html).toContain("1:05");
    expect(html).toContain("Ohne Titel");
    expect(html).toContain("Keine Vorschau");
    expect(html).toContain("aspect-ratio:var(--ratio-video)");
    expect(html).toContain('href="?cursor=c%201&amp;lang=de"');
    expect(bad(html)).toBe(false);
  });

  it("MediaGrid: ohne weitere Seite steht das Ende, im Zeilenmodus nichts", () => {
    const base = {
      locale: "de",
      type: "image",
      items: [grid("image")],
      nextCursor: null,
      section: "Bilder",
    } satisfies ComponentProps<typeof MediaGrid>;
    expect(renderToStaticMarkup(createElement(MediaGrid, base))).toContain("Das ist alles.");
    expect(renderToStaticMarkup(createElement(MediaGrid, { ...base, row: true }))).not.toContain(
      "Das ist alles.",
    );
  });
});
