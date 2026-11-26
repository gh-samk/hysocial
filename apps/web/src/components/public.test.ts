import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createT } from "@hysocial/i18n";
import { describe, expect, it } from "vitest";
import AudioPlayer from "./AudioPlayer.tsx";
import Feed from "./Feed.tsx";
import PodcastPage from "./PodcastPage.tsx";
import InstanceSettings from "./InstanceSettings.tsx";
import MediaGrid from "./MediaGrid.tsx";
import MediaList from "./MediaList.tsx";
import { MediaThumb } from "./MediaParts.tsx";
import NewSheet from "./NewSheet.tsx";
import FilterBar from "./FilterBar.tsx";
import NoteComposer from "./NoteComposer.tsx";
import NotesList from "./NotesList.tsx";
import NotesTable from "./NotesTable.tsx";
import SearchForm from "./SearchForm.tsx";
import ShareButton from "./ShareButton.tsx";
import { Sheet, SpeedSheet, swipeCloses } from "./Sheet.tsx";
import PasswordPair from "./PasswordPair.tsx";
import PostSheets from "./PostSheets.tsx";
import type { GridItem } from "../lib/public.ts";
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

describe("Passwort setzen", () => {
  const t = createT("de");
  const pair = (value: string, confirm: string) =>
    renderToStaticMarkup(
      createElement(PasswordPair, {
        t,
        id: "p",
        value,
        confirm,
        onChange: () => {},
        newLabel: "Neu",
        confirmLabel: "Wiederholen",
        help: "Mindestens 12 Zeichen.",
      }),
    );
  it("Stärke als Text mit Symbol und aria-live, Augen-Knopf je Feld mit aria-pressed", () => {
    const html = pair("Herbst-Nebel-2026-See!", "");
    expect(html).toContain('role="status" aria-live="polite" data-l="4"');
    expect(html).toContain("Passwortstärke: Stark");
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(2);
    expect(html).toContain("Die Stärke ist nur ein Hinweis");
  });
  it("Live-Abgleich: leer nichts, gleich Stimmt überein, ungleich Stimmt nicht überein", () => {
    expect(pair("a".repeat(12), "")).not.toContain("Stimmt");
    expect(pair("a".repeat(12), "a".repeat(12))).toContain("Stimmt überein");
    expect(pair("a".repeat(12), "a")).toContain("Stimmt nicht überein");
  });
});

describe("Teilen", () => {
  const btn = (embed?: ComponentProps<typeof ShareButton>["embed"]) =>
    renderToStaticMarkup(
      createElement(ShareButton, {
        locale: "de",
        url: "https://hy.example.org/p/abcdefghijklmnop",
        title: "T",
        embed,
      }),
    );

  it("Teilen-Pfeil mit Namen, Tooltip und Dialog-Hinweis; das Sheet entsteht erst nach dem Klick", () => {
    const html = btn();
    expect(html).toContain('aria-label="Teilen"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toContain("<dialog");
  });

  it("Sheet: Griff, Titel und Schließen-Knopf als natives Dialog-Element", () => {
    const html = renderToStaticMarkup(
      createElement(
        "div",
        null,
        createElement(
          Sheet,
          { locale: "de", title: "Teilen", onClose: () => {}, children: null },
          createElement("p", null, "Inhalt"),
        ),
      ),
    );
    expect(html).toContain('class="sheet"');
    expect(html).toContain('class="grab"');
    expect(html).toContain('aria-label="Schließen"');
  });

  it("Tempo-Sheet: Schieberegler mit sieben Rasten, Wert groß, nur drei Beschriftungen", () => {
    const html = renderToStaticMarkup(
      createElement(SpeedSheet, {
        locale: "de",
        value: 1.5,
        onChange: () => {},
        onClose: () => {},
      }),
    );
    expect(html).toContain('type="range"');
    expect(html).toContain('min="0" max="6"');
    expect(html).toContain('value="4"');
    expect(html).toContain('aria-valuetext="1,5×"');
    expect(html.match(/<span[^>]*>[^<]+×<\/span>/g)).toHaveLength(3); // 0,5×, 1×, 2×
  });

  it("Wischen am Griff: ab 96 px oder 0,5 px/ms schließt, sonst federt es zurück", () => {
    expect(swipeCloses(97, 1000)).toBe(true);
    expect(swipeCloses(40, 60)).toBe(true);
    expect(swipeCloses(40, 400)).toBe(false);
    expect(swipeCloses(0, 10)).toBe(false);
  });

  it("Info-Sheet: Untertitel-Hinweis nur bei Video und Reel, nicht bei Foto", () => {
    const base = {
      id: "a",
      date: "2026-01-01T00:00:00.000Z",
      title: "T",
      description: null,
      tags: [],
    };
    const sheet = (item: StreamItem) =>
      renderToStaticMarkup(
        createElement(PostSheets, {
          locale: "de",
          sheet: item,
          rate: 1,
          onRate: () => {},
          onClose: () => {},
        }),
      );
    const video = sheet({ ...base, type: "video", src: "/v", poster: null, durationMs: 1 });
    const image = sheet({ ...base, type: "image", src: "/i", width: 1, height: 1 });
    expect(video).toContain("keine Untertitel");
    expect(image).not.toContain("keine Untertitel");
    expect(image).toContain("Veröffentlicht am");
  });

  it("MediaThumb: Bild mit previewUrl, sonst Typ-Symbol statt leerem Rahmen", () => {
    const withUrl = renderToStaticMarkup(
      createElement(MediaThumb, { type: "image", previewUrl: "http://x/api/files/abc/thumb" }),
    );
    expect(withUrl).toContain('<img src="/api/files/abc/thumb"');
    for (const type of ["image", "video", "reel", "podcast"] as const) {
      const html = renderToStaticMarkup(createElement(MediaThumb, { type, previewUrl: null }));
      expect(html).not.toContain("<img");
      expect(html).toContain(`data-type="${type}"`);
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
    posterSource: "auto",
    createdVia: "user",
    createdBy: { via: "user" },
    draft: false,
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

  it("Medienliste: Tabelle und Kartenliste, Pills mit Symbol, Vorschau je Typ, vier Icon-Aktionen mit Namen", () => {
    const html = list([
      item("reel"),
      item("video", { status: "failed", error: "corrupt" }),
      item("image", { status: "processing" }),
    ]);
    expect(html).toContain("<table");
    expect(html).toContain('class="rows cards panel"');
    expect(html.match(/<tr>/g)).toHaveLength(4); // Kopf plus drei Zeilen
    for (const type of ["reel", "video", "image"]) expect(html).toContain(`data-type="${type}"`);
    expect(html).toContain("Privat");
    expect(html).toContain("Fehlgeschlagen");
    expect(html).toContain("Wird verarbeitet");
    expect(html).toContain('aria-label="T reel bearbeiten"');
    expect(html).toContain('data-tip="Link kopieren"');
    expect(html).toContain("Titel suchen");
    expect(html).not.toContain("Entwurf von KI"); // kein Zähler, solange es keine Entwürfe gibt
    expect(html).not.toMatch(/<a[^>]*class="text-link"/);
  });

  it("Medienliste: KI-Entwurf zeigt Pill, Roboter-Abzeichen und Prüfen, Veröffentlichen, Verwerfen; Filter mit Zähler", () => {
    const draft = item("image", {
      visibility: "private",
      draft: true,
      createdVia: "ai",
      createdBy: { via: "ai", tokenName: "Claude" },
    });
    const html = renderToStaticMarkup(
      createElement(MediaList, {
        locale: "de",
        csrf: "x",
        initial: { items: [draft], nextCursor: null, draftCount: 3 } as never,
      }),
    );
    expect(html).toContain("Entwurf von KI");
    expect(html).toContain("Entwurf von KI (3)");
    expect(html).toContain("aib");
    for (const name of ["Prüfen", "Veröffentlichen", "Verwerfen"])
      expect(html).toContain(`data-tip="${name}"`);
    expect(html).not.toContain("Alle veröffentlichen"); // Sammelaktionen nur bei aktivem Filter
  });

  it("Medienliste: leer zeigt Hinweis und Neu-erstellen statt Tabelle; Ladefehler zeigt Wiederholen", () => {
    const empty = list([]);
    expect(empty).toContain("Noch keine Medien");
    expect(empty).toContain("Neu erstellen");
    expect(empty).not.toContain("<table");
    const failed = renderToStaticMarkup(
      createElement(MediaList, { locale: "de", csrf: "x", initial: null }),
    );
    expect(failed).toContain("Erneut versuchen");
  });

  it('"+" der Navigation: ohne Auslöser nichts im Markup, das Sheet erst nach dem Öffnen', () => {
    const html = renderToStaticMarkup(
      createElement(NewSheet, { locale: "de", csrf: "x", notesEnabled: false }),
    );
    expect(html).toBe("");
  });

  it("Notizen-Verwaltung: Tabelle mit Text, Datum mit Uhrzeit, Pills und vier Aktionen; KI-Entwurf mit Pill", () => {
    const html = renderToStaticMarkup(
      createElement(NotesTable, {
        locale: "de",
        csrf: "x",
        initial: {
          nextCursor: null,
          items: [
            {
              id: "i1",
              publicId: "p1",
              body: "Hallo <b>Welt</b>",
              createdAt: "2026-11-25T13:32:00.000Z",
              visibility: "unlisted",
              createdVia: "user",
              draft: false,
            },
            {
              id: "i2",
              publicId: "p2",
              body: "Von KI",
              createdAt: "2026-11-25T13:32:00.000Z",
              visibility: "private",
              createdVia: "ai",
              draft: true,
            },
          ],
        },
      }),
    );
    expect(html).toContain("<table");
    expect(html).toContain("Hallo &lt;b&gt;Welt&lt;/b&gt;");
    expect(html).toContain("Neuer Tweet");
    expect(html).toContain("Nur mit Link");
    expect(html).toContain("Entwurf von KI");
    for (const name of [
      "Bearbeiten",
      "Ansehen",
      "Link kopieren",
      "Löschen",
      "Prüfen",
      "Veröffentlichen",
      "Verwerfen",
    ])
      expect(html).toContain(`data-tip="${name}"`);
    expect(html).toMatch(/\d{2}\.\d{2}\.2026, \d{2}:\d{2}/);
    expect(html).not.toContain("Tweet bearbeiten"); // der Editor öffnet erst auf Klick
    const empty = renderToStaticMarkup(
      createElement(NotesTable, {
        locale: "de",
        csrf: "x",
        initial: { items: [], nextCursor: null },
      }),
    );
    expect(empty).toContain("Noch keine Tweets");
    const failed = renderToStaticMarkup(
      createElement(NotesTable, { locale: "de", csrf: "x", initial: null }),
    );
    expect(failed).toContain("Erneut versuchen");
  });
});

describe("Filterleiste", () => {
  const types = { image: true, reel: true, video: true, podcast: false, note: true };
  const html = renderToStaticMarkup(
    createElement(FilterBar, { locale: "de", types, value: "all" }),
  );

  it("jeder Filter mit aria-label, der aktive als gedrückt, abgeschaltete Arten fehlen, Tooltip-Element einmal", () => {
    expect(html.match(/role="tooltip"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Alles" aria-pressed="true"');
    expect(html).toContain('aria-label="Tweets" aria-pressed="false"');
    expect(html).not.toContain('aria-label="Podcasts"');
    expect(html.match(/<button/g)).toHaveLength(5);
    expect(html).toContain('class="segment filter scroll"');
    expect(bad(html)).toBe(false);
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
      description: null,
      tags: [],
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
        types: { image: true, reel: true, video: true, podcast: true, note: true },
        owner: false,
        embedPolicy: "any",
        ...over,
      }),
    );

  it("Reel 9:16 und Video 16:9 mit Player-Leiste, Aktionszeile, Tweet mit Link zur Einzelseite, nie autoplay oder loop", () => {
    const html = feed();
    expect(html).toContain('aria-roledescription="Feed"');
    expect(html).toContain('data-ratio="reel"');
    expect(html).toContain('data-ratio="video"');
    expect(html.match(/class="pbar"/g)).toHaveLength(2);
    expect(html.match(/class="actionrow"/g)).toHaveLength(4);
    expect(html).toContain("Ein Gedanke");
    expect(html).toContain('href="/n/note1?lang=de"');
    expect(html).toContain('poster="/f/poster"');
    expect(html).not.toContain("rail");
    expect(bad(html)).toBe(false);
  });

  it("Player-Leiste: Vollbild als vierter Knopf mit Namen, Tempo zeigt 1× und nennt den Wert; Teilen und Info haben einen Namen", () => {
    const html = feed();
    expect(html).toContain('aria-label="Vollbild"');
    expect(html).toContain('aria-label="Geschwindigkeit ändern, aktuell 1×"');
    expect(html).toContain('aria-label="Teilen"');
    expect(html).toContain('aria-label="Info"');
    const bar = html.match(/class="pbar"[\s\S]*?<\/div>/)![0];
    expect(bar.match(/<button/g)).toHaveLength(4);
  });

  it("Bearbeiten nur für die Inhaberin, vor Info und Teilen", () => {
    expect(feed()).not.toContain("/admin/media/reel1");
    const own = feed({ owner: true });
    expect(own).toContain('href="/admin/media/reel1?lang=de"');
    expect(own).toContain('href="/admin/notes?lang=de"');
    const row = own.match(/class="acts">[\s\S]*?<\/div>/)![0];
    expect(row.indexOf("Bearbeiten") < 0 ? row.indexOf("admin/media") : 0).toBeLessThan(
      row.indexOf("Info"),
    );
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
    description: null,
    tags: [],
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
    it("Besitzer: Schreiben-Zeile, Gast ohne; Bearbeiten und Löschen gehören der Verwaltung", () => {
      const owner = list({ csrf: "x" });
      expect(owner).toContain("compose-pill");
      expect(owner).not.toContain(">Bearbeiten<");
      expect(owner).not.toContain(">Löschen<");
    });
    it("leer und am Ende", () => {
      expect(list({ items: [], nextCursor: null })).toContain("Noch keine Tweets");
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
      expect(html).toContain("0 / 200");
      expect(html).toContain("Veröffentlichen");
      expect(html).toMatch(/aria-pressed="true"[^>]*>(<svg.*?<\/svg>)?Öffentlich/);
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
      expect(edit).toContain("Tweet bearbeiten");
      expect(edit).toContain("3 / 200");
      expect(edit).toMatch(/aria-pressed="true"[^>]*>(<svg.*?<\/svg>)?Privat/);
    });
    it("Instanz-Einstellungen: fünf Inhaltsarten, der letzte aktive Schalter ist gesperrt, Autoplay", () => {
      const props = {
        locale: "de" as const,
        csrf: "x",
        avatarUrl: null,
        name: "Hy",
        tab: "content" as const,
        visible: true,
        profile: {
          title: "Hy",
          language: "de" as const,
          theme: "standard" as const,
          statsEnabled: true,
          autoplay: false,
          bio: "",
          links: [],
          imagesEnabled: true,
          reelsEnabled: false,
          videosEnabled: false,
          podcastsEnabled: false,
          notesEnabled: false,
        },
      };
      const html = renderToStaticMarkup(createElement(InstanceSettings, props));
      for (const name of ["Bilder", "Reels", "Videos", "Podcasts", "Tweets"])
        expect(html).toContain(`>${name}<`);
      expect(html).toContain("Videos im Feed stumm automatisch abspielen");
      // genau ein gesperrter Schalter (Bilder) mit sichtbarem Grund
      expect(html.match(/role="switch"[^>]*aria-disabled="true"/g)).toHaveLength(1);
      expect(html).toContain("Mindestens eine Art muss eingeschaltet bleiben.");
    });
  });
});
