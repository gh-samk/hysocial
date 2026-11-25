import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FilterChips from "./FilterChips.tsx";
import MediaGrid from "./MediaGrid.tsx";
import { MediaThumb } from "./MediaParts.tsx";
import Mosaic from "./Mosaic.tsx";
import Player from "./Player.tsx";
import SearchForm from "./SearchForm.tsx";
import ShareDialog from "./ShareDialog.tsx";
import { ReelStage } from "./ReelViewer.tsx";
import { createT } from "@hysocial/i18n";
import type { GridItem } from "../lib/public.ts";
import type { MosaicTile } from "../lib/mosaic.ts";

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

  it("MediaGrid: ohne weitere Seite steht das Ende", () => {
    const base = {
      locale: "de",
      type: "image",
      items: [grid("image")],
      nextCursor: null,
      section: "Bilder",
    } satisfies ComponentProps<typeof MediaGrid>;
    expect(renderToStaticMarkup(createElement(MediaGrid, base))).toContain("Das ist alles.");
  });

  it("MediaGrid gemischt und nummeriert: geordnete Liste, Typname, Zähler ab Offset, Link mit Quelle", () => {
    const html = renderToStaticMarkup(
      createElement(MediaGrid, {
        locale: "de",
        items: [grid("video"), grid("reel", { publicId: "b", durationMs: null })],
        nextCursor: "7",
        section: "Sammlung",
        label: "Beiträge der Sammlung",
        numbered: { start: 24 },
        more: { api: "/api/public/collections/x", page: "" },
      }),
    );
    expect(html).toMatch(/^<ol[^>]*aria-label="Beiträge der Sammlung"/);
    expect(html).toContain("aspect-ratio:var(--ratio-image)");
    expect(html).toContain('aria-hidden="true">25<');
    expect(html).toContain('aria-hidden="true">26<');
    expect(html).toContain("Video · 1:05");
    expect(html).toContain(">Reel<");
    expect(html).toContain('href="?cursor=7&amp;n=26&amp;lang=de"');
    expect(bad(html)).toBe(false);
  });

  it("MediaGrid Typ-Bereich: Dauer ohne aria-label am Span, sichtbar plus versteckter Text", () => {
    const html = renderToStaticMarkup(
      createElement(MediaGrid, {
        locale: "de",
        type: "video",
        items: [grid("video")],
        nextCursor: null,
        section: "Videos",
      }),
    );
    expect(html).not.toMatch(/<span[^>]*aria-label/);
    expect(html).toContain(
      '<span aria-hidden="true">1:05</span><span class="visually-hidden">Dauer 1:05</span>',
    );
  });

  it("MediaGrid für Suche: Link behält q, keine Nummern", () => {
    const html = renderToStaticMarkup(
      createElement(MediaGrid, {
        locale: "de",
        items: [grid("image")],
        nextCursor: "c1",
        section: "Suche",
        more: { api: "/api/public/search?q=a", page: "?q=a" },
      }),
    );
    expect(html).toContain('href="?q=a&amp;cursor=c1&amp;lang=de"');
    expect(html).not.toContain("<ol");
  });
});

describe("SearchForm", () => {
  const attack = '"><script>alert(1)</script>';
  const form = (state: ComponentProps<typeof SearchForm>["state"], q = attack) =>
    renderToStaticMarkup(
      createElement(SearchForm, {
        locale: "de",
        q,
        state,
        truncated: false,
        retryHref: "/search?q=x",
      }),
    );

  it("escaped q im Attribut und im Ergebnistext", () => {
    for (const state of ["results", "empty"] as const) {
      const html = form(state);
      expect(html).not.toContain("<script>");
      expect(html).toContain('value="&quot;&gt;&lt;script&gt;');
    }
    expect(form("results")).toContain("Treffer für „&quot;&gt;&lt;script&gt;");
    expect(form("empty")).toContain("Zu „&quot;&gt;&lt;script&gt;");
  });

  it("Fokusziel je Zustand: genau eines", () => {
    const states = ["idle", "results", "empty", "noTerms", "error", "rateLimited"] as const;
    for (const s of states) expect(form(s, "x").match(/data-focus-first/g)).toHaveLength(1);
    expect(form("results", "x")).toMatch(/<h2 id="results"[^>]*data-focus-first/);
    expect(form("idle", "")).toMatch(/<h1[^>]*data-focus-first/);
  });

  it("Meldungen: noTerms am Feld, Fehler und Limit als alert, Formular bleibt", () => {
    expect(form("noTerms", "!!")).toContain('aria-invalid="true"');
    expect(form("noTerms", "!!")).toContain('aria-describedby="search-note"');
    for (const s of ["error", "rateLimited"] as const) {
      const html = form(s, "x");
      expect(html).toContain('role="alert"');
      expect(html).toContain('role="search"');
    }
    expect(form("error", "x")).toContain('href="/search?q=x"');
    expect(form("rateLimited", "x")).not.toMatch(/\d+ Sekunden|Countdown/);
  });

  it("Suchfeld: 100 Zeichen, GET, kein autoplay", () => {
    const html = form("idle", "");
    expect(html).toContain('maxLength="100"');
    expect(html).toContain('method="get"');
    expect(bad(html)).toBe(false);
  });
});

describe("ShareDialog", () => {
  const dlg = (over: Partial<ComponentProps<typeof ShareDialog>> = {}) =>
    renderToStaticMarkup(
      createElement(ShareDialog, {
        locale: "de",
        postUrl: "https://hy.example.org/p/abcdefghijklmnop",
        type: "video",
        publicId: "abcdefghijklmnop",
        title: 'Er sagt "Hi" <b>',
        visibility: "public",
        embedPolicy: "any",
        origin: "https://hy.example.org",
        ...over,
      }),
    );

  it("public + any: Link, Einbetten (title escaped, ohne allow/autoplay) und Feed", () => {
    const html = dlg();
    expect(html).toContain("https://hy.example.org/p/abcdefghijklmnop");
    expect(html).toContain("https://hy.example.org/feed/videos.xml");
    expect(html).toContain(
      "&lt;iframe src=&quot;https://hy.example.org/embed/abcdefghijklmnop&quot;",
    );
    expect(html).toContain("Er sagt &amp;#34;Hi&amp;#34; &amp;#60;b&amp;#62;");
    expect(html).not.toMatch(/allow=|autoplay/);
  });

  it("unlisted: kein Feed; Richtlinie off: kein Einbetten; list: Hinweis", () => {
    expect(dlg({ visibility: "unlisted" })).not.toContain("/feed/videos.xml");
    const off = dlg({ embedPolicy: "off" });
    expect(off).not.toContain("embed/abcdefghijklmnop");
    expect(off).not.toContain("Einbettungscode");
    expect(dlg({ embedPolicy: "list" })).toContain("nur bestimmte Seiten einbetten");
  });

  it("MediaThumb: Bild mit previewUrl, sonst Typ-Symbol statt leerem Rahmen", () => {
    const withUrl = renderToStaticMarkup(
      createElement(MediaThumb, { type: "image", previewUrl: "http://x/api/files/abc/thumb" }),
    );
    expect(withUrl).toContain('<img src="/api/files/abc/thumb"');
    for (const type of ["image", "video", "reel", "podcast"] as const) {
      const html = renderToStaticMarkup(createElement(MediaThumb, { type, previewUrl: null }));
      expect(html).not.toContain("<img");
      expect(html).toContain("media-thumb-empty");
      expect(html).toContain("<svg");
    }
  });
});

describe("Mosaik und Filter-Chips", () => {
  const tile = (type: MosaicTile["type"], over: Partial<MosaicTile> = {}): MosaicTile => ({
    id: `id-${type}`,
    type,
    title: "Titel",
    thumbUrl: "/api/files/x/thumb",
    durationMs: 65_000,
    text: null,
    ...over,
  });
  const html = renderToStaticMarkup(
    createElement(Mosaic, {
      locale: "de",
      items: [
        tile("reel"),
        tile("video"),
        tile("image", { durationMs: null }),
        tile("podcast", { thumbUrl: null }),
        tile("note", { title: null, thumbUrl: null, durationMs: null, text: "Ein Gedanke" }),
      ],
      nextCursor: "c 1",
      notesEnabled: true,
    }),
  );

  it("Kacheln: Format als Variable, Link in den Feed, Name am Link, Dauer nur für Zuhören und Sehen", () => {
    expect(html).toContain("--r:0.5625");
    expect(html).toContain("--r:1.7778");
    expect(html).toContain('href="/feed?start=id-reel&amp;lang=de"');
    expect(html).toContain('aria-label="Titel, Reel, Dauer 1:05"');
    expect(html).toContain('aria-label="Titel, Podcast-Folge, Dauer 1:05"');
    expect(html).toContain('aria-label="Gedanke: Ein Gedanke"');
    expect(html).toContain("Keine Vorschau");
    expect(html.match(/class="dur"/g)).toHaveLength(3);
    expect(html).toContain('alt=""');
  });

  it("ohne JS: Link mit Cursor als noscript, kein Autoplay", () => {
    expect(html).toContain("<noscript>");
    expect(html).toContain('href="?cursor=c%201&amp;lang=de"');
    expect(bad(html)).toBe(false);
  });

  it("Chips: jeder mit aria-label, nur der aktive zeigt das Wort sichtbar, Tooltip-Element einmal", () => {
    expect(html.match(/role="tooltip"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Alles" aria-pressed="true"');
    expect(html).toContain('aria-label="Gedanken" aria-pressed="false"');
    expect(html.match(/<button[^>]*class="filter-chip"/g)).toHaveLength(6);
  });

  it("Chip-Leiste ist auch einzeln nutzbar (Feed): Medienvariante", () => {
    const feed = renderToStaticMarkup(
      createElement(FilterChips, {
        items: [{ key: "all", icon: "grid", label: "Alles" }],
        value: "all",
        onChange: () => {},
        label: "Feed filtern",
        onMedia: true,
      }),
    );
    expect(feed).toContain('class="filter-chips on-media"');
    expect(feed).toContain('aria-label="Feed filtern"');
  });
});
