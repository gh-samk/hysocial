import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { uuid5 } from "./uuid5.ts";
import {
  channelFor,
  notesRssXml,
  rssXml,
  type FeedData,
  type FeedItem,
  type FeedSite,
} from "./feed.ts";

const ORIGIN = "https://hy.example.org";
const site: FeedSite = {
  title: "Hy & <Co>",
  description: "",
  language: "de",
  author: null,
  category: null,
  explicit: false,
  coverUrl: null,
};
const item = (over: Partial<FeedItem> = {}): FeedItem => ({
  publicId: "abcdefghijklmnop",
  title: `A & B <"x"> ']]>' 😀\u0000`,
  description: "Text <b>kein HTML</b>",
  publishedAt: "2026-03-01T10:00:00.000Z",
  createdAt: "2026-02-01T10:00:00.000Z",
  durationMs: null,
  season: null,
  episode: null,
  explicit: false,
  enclosure: { variant: "display", mime: "image/webp", sizeBytes: 1234 },
  hasFeedImage: false,
  ...over,
});
const data = (items: FeedItem[]): FeedData => ({ collection: null, items });
const build = (items: FeedItem[], source = {}) =>
  rssXml(ORIGIN, channelFor(ORIGIN, site, source, data(items)), items);

const hasXmllint = (() => {
  try {
    execFileSync("xmllint", ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const lint = (xml: string) => {
  const f = join(mkdtempSync(join(tmpdir(), "hy-feed-")), "feed.xml");
  writeFileSync(f, xml);
  execFileSync("xmllint", ["--noout", f], { stdio: "pipe" });
};

describe("rssXml", () => {
  it("Pflichtfelder im channel und je item", () => {
    const xml = build([item()]);
    for (const p of [
      "<title>Hy &amp; &lt;Co&gt;</title>",
      `<link>${ORIGIN}/</link>`,
      "<description>Bilder, Reels",
      '<atom:link href="https://hy.example.org/feed.xml" rel="self" type="application/rss+xml"/>',
      `<guid isPermaLink="true">${ORIGIN}/p/abcdefghijklmnop</guid>`,
      "<pubDate>Sun, 01 Mar 2026 10:00:00 GMT</pubDate>",
      `<enclosure url="${ORIGIN}/api/files/abcdefghijklmnop/display" length="1234" type="image/webp"/>`,
      "<title>A &amp; B &lt;&quot;x&quot;&gt; &apos;]]&gt;&apos; 😀</title>",
    ])
      expect(xml, p).toContain(p);
    expect(xml).not.toContain("original");
    expect(xml).not.toContain("<b>");
  });

  it("Typ und Sammlung: eigener Kopf, Adressen aus dem Ursprung", () => {
    expect(build([], { type: "reel" })).toContain(`<link>${ORIGIN}/reels</link>`);
    const col = { title: "Meine <Reise>", description: "" };
    const ch = channelFor(
      ORIGIN,
      site,
      { collectionId: "abcdefghijklmnop" },
      { collection: col, items: [] },
    );
    expect(ch).toMatchObject({
      title: "Meine <Reise>",
      link: `${ORIGIN}/c/abcdefghijklmnop`,
      selfUrl: `${ORIGIN}/feed/c-abcdefghijklmnop.xml`,
    });
    expect(ch.description).not.toBe("");
  });

  it("ohne Titel und Datum: Platzhalter-Titel, Fallback auf createdAt", () => {
    const xml = build([item({ title: null, publishedAt: null })]);
    expect(xml).toContain("<title>Ohne Titel</title>");
    expect(xml).toContain("<pubDate>Sun, 01 Feb 2026 10:00:00 GMT</pubDate>");
  });

  describe("Podcast", () => {
    const show: FeedSite = {
      ...site,
      title: "Show & <Tell>",
      description: "Beschreibung",
      author: "Sam <S>",
      category: "Health & Fitness",
      explicit: true,
      coverUrl: "https://evil.example/api/files/cccccccccccccccc/feed",
    };
    const episode = (over: Partial<FeedItem> = {}) =>
      item({
        title: "Folge & Co",
        durationMs: 61_500,
        season: 1,
        episode: 3,
        enclosure: { variant: "web", mime: "audio/mp4", sizeBytes: 98765 },
        hasFeedImage: true,
        ...over,
      });
    const podcast = (s: FeedSite, items: FeedItem[]) =>
      rssXml(ORIGIN, channelFor(ORIGIN, s, { type: "podcast" }, data(items)), items);

    it("uuid5: Testvektor der Podcasting-2.0-Spezifikation", () =>
      expect(uuid5("podnews.net/rss", "ead4c236-bf58-58c6-a2c6-a6b28d128cb6")).toBe(
        "9b024349-ccf0-5f69-a609-6b82873eab3c",
      ));

    it("Pflichtliste im Kanal und je Folge; Adressen aus APP_URL", () => {
      const xml = podcast(show, [episode()]);
      for (const p of [
        'xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"',
        'xmlns:podcast="https://podcastindex.org/namespace/1.0"',
        "<title>Show &amp; &lt;Tell&gt;</title>",
        `<link>${ORIGIN}/podcasts</link>`,
        "<language>de</language>",
        "<itunes:author>Sam &lt;S&gt;</itunes:author>",
        "<itunes:explicit>true</itunes:explicit>",
        '<itunes:category text="Health &amp; Fitness"/>',
        `<itunes:image href="${ORIGIN}/api/files/cccccccccccccccc/feed"/>`,
        "<itunes:type>episodic</itunes:type>",
        "<podcast:locked>no</podcast:locked>",
        `<podcast:guid>${uuid5("hy.example.org/feed/podcasts.xml", "ead4c236-bf58-58c6-a2c6-a6b28d128cb6")}</podcast:guid>`,
        "<podcast:medium>podcast</podcast:medium>",
        `<atom:link href="${ORIGIN}/feed/podcasts.xml" rel="self"`,
        "<title>Folge &amp; Co</title>",
        `<enclosure url="${ORIGIN}/api/files/abcdefghijklmnop/web" length="98765" type="audio/mp4"/>`,
        "<itunes:duration>62</itunes:duration>",
        "<itunes:episode>3</itunes:episode>",
        "<itunes:season>1</itunes:season>",
        "<itunes:episodeType>full</itunes:episodeType>",
        "<itunes:explicit>false</itunes:explicit>",
        `<itunes:image href="${ORIGIN}/api/files/abcdefghijklmnop/feed"/>`,
      ])
        expect(xml, p).toContain(p);
      expect(xml).not.toContain("evil.example");
      expect(xml).not.toContain("original");
    });

    it("Folge ohne eigenes Cover nutzt das Podcast-Cover als itunes:image, mit Cover das eigene", () => {
      const xml = podcast(show, [
        episode({ hasFeedImage: false }),
        episode({ publicId: "bbbbbbbbbbbbbbbb" }),
      ]);
      const [bare, own] = xml.split("<item>").slice(1) as [string, string];
      expect(bare).toContain(`<itunes:image href="${ORIGIN}/api/files/cccccccccccccccc/feed"/>`);
      expect(own).toContain(`<itunes:image href="${ORIGIN}/api/files/bbbbbbbbbbbbbbbb/feed"/>`);
    });

    it("Reihenfolge bleibt wie geliefert", () => {
      const xml = podcast(show, [episode({ title: "Neu" }), episode({ title: "Alt" })]);
      expect(xml.indexOf("Neu")).toBeLessThan(xml.indexOf("Alt"));
    });

    it("leere Show: gültige Struktur ohne leere Tags und ohne itunes:image/episode/season", () => {
      const xml = podcast(site, [episode({ season: null, episode: null, hasFeedImage: false })]);
      expect(xml).not.toMatch(/<([\w:]+)><\/\1>/); // keine leeren Textelemente
      expect(xml).not.toContain("itunes:image");
      expect(xml).not.toContain("itunes:author");
      expect(xml).not.toContain("itunes:category");
      expect(xml).not.toContain("itunes:episode>");
      expect(xml).not.toContain("itunes:season");
    });

    it("normale Feeds tragen keine Podcast-Felder", () =>
      expect(build([item()], { type: "image" })).not.toContain("itunes"));

    describe.skipIf(!hasXmllint)("xmllint", () => {
      it("wohlgeformt: Show, leere Show, leere Liste", () => {
        lint(podcast(show, [episode()]));
        lint(podcast(site, [episode({ hasFeedImage: false })]));
        lint(podcast(site, []));
      });
    });
  });

  describe.skipIf(!hasXmllint)("xmllint", () => {
    it("wohlgeformt: leer, mit Sonderzeichen, 100-kB-Beschreibung", () => {
      lint(build([]));
      lint(
        build([item(), item({ publicId: "bbbbbbbbbbbbbbbb", description: "x&".repeat(50_000) })]),
      );
    });
    it("Steuerzeichen und Surrogate zerstören das XML nicht", () =>
      lint(build([item({ title: "a\u0008b\ud800c\u001f", description: "\u0000" })])));
  });
});

describe("Feed der Gedanken", () => {
  const xml = notesRssXml(ORIGIN, site, [
    {
      publicId: "nnnnnnnnnnnnnnnn",
      body: "Zeile 1\nZeile <2> & mehr",
      createdAt: "2026-02-01T10:00:00.000Z",
    },
    { publicId: "mmmmmmmmmmmmmmmm", body: "😀".repeat(100), createdAt: "2026-01-01T10:00:00.000Z" },
  ]);
  it("Link auf /n/<id>, Text escaped, kein enclosure, Titel auf 80 Zeichen gekürzt", () => {
    expect(xml).toContain("<link>https://hy.example.org/n/nnnnnnnnnnnnnnnn</link>");
    expect(xml).toContain("Zeile &lt;2&gt; &amp; mehr");
    expect(xml).not.toContain("enclosure");
    expect(xml).toContain(`<title>${"😀".repeat(79)}…</title>`);
    expect(xml).toContain("/feed/notes.xml");
  });
});
