import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import AudioPlayer from "./AudioPlayer.tsx";
import Feed from "./Feed.tsx";
import FilterChips from "./FilterChips.tsx";
import PodcastPage from "./PodcastPage.tsx";
import InstanceSettings from "./InstanceSettings.tsx";
import MediaGrid from "./MediaGrid.tsx";
import MediaList from "./MediaList.tsx";
import { MediaThumb } from "./MediaParts.tsx";
import NewSheet from "./NewSheet.tsx";
import Mosaic from "./Mosaic.tsx";
import NoteComposer from "./NoteComposer.tsx";
import NotesList from "./NotesList.tsx";
import Player from "./Player.tsx";
import SearchForm from "./SearchForm.tsx";
import ShareDialog from "./ShareDialog.tsx";
import type { GridItem } from "../lib/public.ts";
import type { MosaicTile } from "../lib/mosaic.ts";
import type { PodcastItem, StreamItem } from "../lib/stream.ts";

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
    for (const type of ["video", "reel"] as const) {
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
      expect(html).toContain("<video");
      expect(html).toContain('controls=""');
      expect(html).toContain('preload="none"');
      expect(bad(html)).toBe(false);
    }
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

describe("Verwaltung", () => {
  const item = (type: string, over: Record<string, unknown> = {}) => ({
    id: `id-${type}`,
    publicId: `pub-${type}`,
    type,
    title: `T ${type}`,
    description: null,
    width: null,
    height: null,
    durationMs: null,
    sizeBytes: null,
    visibility: "private",
    hasPassword: false,
    status: "ready",
    error: null,
    previewUrl: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    publishedAt: null,
    season: null,
    episode: null,
    explicit: false,
    ...over,
  });
  const list = (items: unknown[]) =>
    renderToStaticMarkup(
      createElement(MediaList, {
        locale: "de",
        csrf: "x",
        initial: { items, nextCursor: null } as never,
      }),
    );

  it("Medienliste: Kachel-Raster mit Statuschips, Vorschau je Typ, 44-px-Aktionen als Links und Knöpfe", () => {
    const html = list([
      item("reel"),
      item("video", { status: "failed", error: "corrupt" }),
      item("image", { status: "processing" }),
    ]);
    expect(html).not.toContain("<table");
    expect(html.match(/class="media-tile"/g)).toHaveLength(3);
    for (const type of ["reel", "video", "image"]) expect(html).toContain(`data-type="${type}"`);
    expect(html).toContain("chip-ready");
    expect(html).toContain("chip-failed");
    expect(html).toContain("chip-processing");
    expect(html).toContain("aspect-ratio:var(--ratio-reel)");
    expect(html).toContain("aspect-ratio:var(--ratio-video)");
    expect(html).toContain("aspect-ratio:1 / 1");
    expect(html).toContain("Bearbeiten");
  });

  it("Medienliste: leer zeigt Hinweis und Neu-erstellen statt Raster; Ladefehler zeigt Wiederholen", () => {
    const empty = list([]);
    expect(empty).toContain("Noch keine Medien");
    expect(empty).toContain("Neu erstellen");
    expect(empty).not.toContain("media-grid");
    const failed = renderToStaticMarkup(
      createElement(MediaList, { locale: "de", csrf: "x", initial: null }),
    );
    expect(failed).toContain("Erneut versuchen");
  });

  it('"+" der Admin-Leiste: Knopf mit Namen, Sheet erst nach dem Öffnen', () => {
    const html = renderToStaticMarkup(
      createElement(NewSheet, { locale: "de", csrf: "x", notesEnabled: false, maxBytes: 1024 }),
    );
    expect(html).toContain("Neu erstellen");
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("<dialog");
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
    expect(html).toContain("tile-none");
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

describe("Feed und Podcast-Player", () => {
  const date = "2026-01-01T00:00:00.000Z";
  const items: StreamItem[] = [
    {
      id: "reel1",
      date,
      type: "reel",
      title: "Mein Reel",
      description: "Text",
      tags: ["a"],
      src: "/f/web",
      poster: "/f/poster",
      durationMs: 9000,
    },
    {
      id: "vid1",
      date,
      type: "video",
      title: "Mein Video",
      description: null,
      tags: [],
      src: "/g/web",
      poster: null,
      durationMs: 61_000,
    },
    {
      id: "pod1",
      date,
      type: "podcast",
      title: "Folge",
      src: "/h/web",
      coverUrl: null,
      durationMs: 220_000,
    },
    { id: "note1", date, type: "note", text: "Ein Gedanke" },
  ];
  const feed = (over: Partial<ComponentProps<typeof Feed>> = {}) =>
    renderToStaticMarkup(
      createElement(Feed, {
        locale: "de",
        filter: "all",
        items,
        nextCursor: null,
        startId: null,
        autoplay: true,
        origin: "https://hy.example.org",
        siteName: "Hy",
        avatarUrl: null,
        ...over,
      }),
    );

  it("Reel-Folie 9:16 mit Rail, Videokarte 16:9 mit Steuerzeile, Gedanke mit Link zur Einzelseite, nie autoplay oder loop", () => {
    const html = feed();
    expect(html).toContain('aria-roledescription="Feed"');
    expect(html).toContain('class="rail"');
    expect(html).toContain('class="vframe"');
    expect(html).toContain('class="vctl"');
    expect(html).toContain("Ein Gedanke");
    expect(html).toContain('href="/n/note1?lang=de"');
    expect(html).toContain('poster="/f/poster"');
    expect(bad(html)).toBe(false);
  });

  it("Tempo-Knopf zeigt 1× und nennt den Wert; Teilen und Info haben einen Namen", () => {
    const html = feed();
    expect(html).toContain('aria-label="Geschwindigkeit ändern, aktuell 1×"');
    expect(html).toContain('aria-label="Teilen"');
    expect(html).toContain('aria-label="Info"');
  });

  it("Chips nur auf Alles, Reels, Videos; im Bilder-Feed keine", () => {
    expect(feed()).toContain('aria-label="Reels"');
    expect(feed({ filter: "image", items: [] })).not.toContain("filter-chips");
  });

  it("Ende: ohne weitere Seite das Ende, mit weiterer Seite Link mit Cursor für den Weg ohne JS", () => {
    expect(feed()).toContain("Du bist am Ende.");
    const more = feed({ nextCursor: "abc def" });
    expect(more).not.toContain("Du bist am Ende.");
    expect(more).toContain("/feed?cursor=abc%20def&amp;lang=de");
  });

  it("leerer Feed zeigt den Leerzustand", () => {
    expect(feed({ items: [] })).toContain("Im Feed ist noch nichts");
  });

  it("AudioPlayer: Start mit Namen, Stopp aus, kein autoplay, Zeitleiste mit Wert", () => {
    const html = renderToStaticMarkup(
      createElement(AudioPlayer, {
        locale: "de",
        title: "Folge",
        src: "/f/web",
        durationMs: 220_000,
        rate: 1.5,
        onRate: () => {},
      }),
    );
    expect(html).toContain('data-state="idle"');
    expect(html).toContain('aria-label="Abspielen"');
    expect(html).toMatch(/aria-label="Stopp, zurück an den Anfang"[^>]*disabled/);
    expect(html).toContain('aria-label="15 Sekunden zurück"');
    expect(html).toContain('aria-label="30 Sekunden vor"');
    expect(html).toContain("1,5×");
    expect(html).toContain('aria-valuetext="0:00 von 3:40"');
    expect(html).toContain("3:40");
    expect(bad(html)).toBe(false);
  });
});

describe("PodcastPage", () => {
  const ep = (id: string, coverUrl: string | null): PodcastItem => ({
    id,
    date: "2026-01-01T00:00:00.000Z",
    type: "podcast",
    title: `Folge ${id}`,
    src: `/api/files/${id}/web`,
    coverUrl,
    durationMs: 65_000,
  });
  const page = (over: Partial<ComponentProps<typeof PodcastPage>> = {}) =>
    renderToStaticMarkup(
      createElement(PodcastPage, {
        locale: "de",
        title: "Mein Podcast",
        description: "Worum es geht",
        coverUrl: "/api/files/c/feed",
        episodes: [ep("a", "/api/files/a/cover"), ep("b", "/api/files/c/thumb")],
        nextCursor: null,
        openId: null,
        shareUrl: "https://hy.example.org/podcast",
        ...over,
      }),
    );

  it("Podcast-Cover und Folgenliste mit Cover je Folge, Start je Folge, noch kein Player", () => {
    const html = page();
    expect(html).toContain('class="pod-cover-lg"');
    expect(html).toContain('alt="Cover von Mein Podcast"');
    expect(html).toContain('src="/api/files/a/cover"');
    expect(html).toContain('src="/api/files/c/thumb"');
    expect(html).toContain('aria-label="Folge abspielen: Folge a"');
    expect(html).toContain("Das sind alle Folgen.");
    expect(html).not.toContain("aplayer");
    expect(bad(html)).toBe(false);
  });

  it("geöffnete Folge zeigt den Player, ohne zu starten; mehr Seiten: Link mit Cursor", () => {
    const html = page({ openId: "b", nextCursor: "x y" });
    expect(html.match(/class="aplayer"/g)).toHaveLength(1);
    expect(html).toContain('data-open="true"');
    expect(html).toContain("?cursor=x%20y&amp;lang=de");
    expect(html).not.toContain("Das sind alle Folgen.");
  });

  it("ohne Folgen der Leerzustand, ohne Podcast-Cover kein Titelbild", () => {
    const html = page({ episodes: [], coverUrl: null });
    expect(html).toContain("Noch keine Folgen");
    expect(html).not.toContain("pod-cover-lg");
  });

  it("Folge ohne jedes Cover zeigt einen ruhigen Platzhalter statt eines Bildes", () => {
    const html = page({ episodes: [ep("z", null)], coverUrl: null });
    expect(html).toContain("ep-cover ep-cover-none");
  });

  describe("Gedanken", () => {
    const list = (over: Partial<ComponentProps<typeof NotesList>> = {}) =>
      renderToStaticMarkup(
        createElement(NotesList, {
          locale: "de",
          items: [
            {
              publicId: "nnnnnnnnnnnnnnnn",
              body: "Zeile 1\n<b>fett</b> https://example.org",
              createdAt: "2026-01-01T00:00:00.000Z",
            },
          ],
          nextCursor: "c1",
          pagePath: "/notes",
          apiPath: "/api/public/notes",
          name: "Hy",
          avatarUrl: null,
          origin: "https://hy.example.org",
          ...over,
        }),
      );
    it("Liste: Text nur escaped, keine Auto-Links, Datum als Link, Nachladen als Link ohne JS", () => {
      const html = list();
      expect(html).toContain("&lt;b&gt;fett&lt;/b&gt;");
      expect(html).not.toContain("<b>fett");
      expect(html).not.toMatch(/<a[^>]*href="https:\/\/example\.org/);
      expect(html).toContain('href="/n/nnnnnnnnnnnnnnnn?lang=de"');
      expect(html).toContain('href="/notes?cursor=c1&amp;lang=de"');
      expect(html).not.toContain("compose-pill");
    });
    it("Besitzer: Schreiben-Zeile; Verwaltung mit Bearbeiten und Löschen; Gast ohne beides", () => {
      const owner = list({ csrf: "x" });
      expect(owner).toContain("compose-pill");
      expect(owner).not.toContain(">Bearbeiten<");
      const item = {
        publicId: "nnnnnnnnnnnnnnnn",
        id: "11111111-1111-4111-8111-111111111111",
        body: "T",
        createdAt: "2026-01-01T00:00:00.000Z",
        visibility: "unlisted" as const,
      };
      const admin = list({ csrf: "x", manage: true, items: [item] });
      expect(admin).toContain(">Bearbeiten<");
      expect(admin).toContain(">Löschen<");
      expect(admin).toContain("Nur mit Link");
    });
    it("leer und am Ende", () => {
      expect(list({ items: [], nextCursor: null })).toContain("Noch keine Gedanken");
      expect(list({ nextCursor: null })).toContain("Das ist alles.");
    });
    it("Editor: Zähler, drei Sichtbarkeiten (Standard Öffentlich), Speichern beim Bearbeiten", () => {
      const html = renderToStaticMarkup(
        createElement(NoteComposer, {
          locale: "de",
          csrf: "x",
          onSaved: () => {},
          onClose: () => {},
        }),
      );
      expect(html).toContain("0 von 200");
      expect(html).toContain("Veröffentlichen");
      expect(html).toMatch(/checked="" value="public"/);
      for (const v of ["Öffentlich", "Nur mit Link", "Privat"]) expect(html).toContain(v);
      expect(html).toContain("disabled");
      const edit = renderToStaticMarkup(
        createElement(NoteComposer, {
          locale: "de",
          csrf: "x",
          note: {
            publicId: "p",
            id: "i",
            body: "Alt",
            createdAt: "2026-01-01T00:00:00.000Z",
            visibility: "private",
          },
          onSaved: () => {},
          onClose: () => {},
        }),
      );
      expect(edit).toContain("Gedanken bearbeiten");
      expect(edit).toContain("3 von 200");
      expect(edit).toMatch(/checked="" value="private"/);
    });
    it("Instanz-Einstellungen: Schalter Gedanken und Autoplay", () => {
      const html = renderToStaticMarkup(
        createElement(InstanceSettings, {
          locale: "de",
          csrf: "x",
          profile: {
            title: "Hy",
            language: "de",
            theme: "standard",
            statsEnabled: true,
            notesEnabled: true,
            autoplay: false,
          },
        }),
      );
      expect(html).toContain("Gedanken anzeigen");
      expect(html).toContain("Videos im Feed stumm automatisch abspielen");
    });
  });
});
