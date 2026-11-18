import { describe, expect, it } from "vitest";
import {
  buildMatchQuery,
  collectionShows,
  frameAncestors,
  normalizeTag,
  normalizeTags,
  parseEmbedOrigins,
} from "./domain.ts";

describe("normalizeTag", () => {
  it("NFC, klein, Leerraum zu Bindestrich", () => {
    expect(normalizeTag("  Mein  Tag ")).toBe("mein-tag");
    expect(normalizeTag("Café")).toBe("café"); // NFD → NFC
    expect(normalizeTag("ÄÖÜß")).toBe("äöüß");
    expect(normalizeTag("日本語2")).toBe("日本語2");
  });
  it("lehnt Länge, Sonderzeichen und Leeres ab", () => {
    expect(normalizeTag("a".repeat(40))).not.toBeNull();
    expect(normalizeTag("a".repeat(41))).toBeNull();
    for (const bad of ["", "   ", "a/b", 'a"b', "<b>", "a_b", "a.b", "😀", "a\u0000b", "../x"])
      expect(normalizeTag(bad), bad).toBeNull();
  });
});

describe("normalizeTags", () => {
  it("entfernt Duplikate nach Normalisierung, Limit 10, ungültig = null", () => {
    expect(normalizeTags(["Foo", "foo", "FOO "])).toEqual(["foo"]);
    expect(normalizeTags(Array.from({ length: 10 }, (_, i) => `t${i}`))).toHaveLength(10);
    expect(normalizeTags(Array.from({ length: 11 }, (_, i) => `t${i}`))).toBeNull();
    expect(normalizeTags(["ok", "no/pe"])).toBeNull();
    expect(normalizeTags([])).toEqual([]);
  });
});

describe("buildMatchQuery", () => {
  it("quotet jedes Wort mit Präfix-*", () => {
    expect(buildMatchQuery("Alpha beta")).toBe('"Alpha"* "beta"*');
    expect(buildMatchQuery("café")).toBe('"café"*');
  });
  it("neutralisiert Anführungszeichen, *, Klammern, NEAR, OR, Spaltenfilter", () => {
    expect(buildMatchQuery('a" OR "b')).toBe('"a"* "OR"* "b"*');
    expect(buildMatchQuery("NEAR(a b)")).toBe('"NEAR"* "a"* "b"*');
    expect(buildMatchQuery("title:foo *")).toBe('"title"* "foo"*');
    expect(buildMatchQuery("a-b")).toBe('"a"* "b"*');
  });
  it("leer oder nur Sonderzeichen = null; höchstens 5 Wörter, 100 Zeichen", () => {
    for (const s of ["", "   ", '"*)(', "-- ;"]) expect(buildMatchQuery(s), s).toBeNull();
    expect(buildMatchQuery("a b c d e f g")).toBe('"a"* "b"* "c"* "d"* "e"*');
    expect(buildMatchQuery(`${"x".repeat(10_000)}`)).toBe(`"${"x".repeat(100)}"*`);
    expect(buildMatchQuery(`${" ".repeat(100)}spät`)).toBeNull();
  });
});

describe("collectionShows", () => {
  it("Matrix", () => {
    const vis = ["public", "unlisted", "password", "private"] as const;
    const expected = {
      public: [true, false, false, false],
      unlisted: [true, true, false, false],
      private: [false, false, false, false],
    } as const;
    for (const [c, row] of Object.entries(expected))
      vis.forEach((m, i) =>
        expect(collectionShows(c as keyof typeof expected, m), `${c}/${m}`).toBe(row[i]),
      );
  });
});

describe("parseEmbedOrigins", () => {
  it("nimmt Ursprünge an, normalisiert und entdoppelt", () => {
    expect(
      parseEmbedOrigins(["https://Example.com", "https://example.com", "https://a.b.de:8443"]),
    ).toEqual(["https://example.com", "https://a.b.de:8443"]);
    expect(parseEmbedOrigins(["https://*.example.com", "http://localhost:3000"])).toEqual([
      "https://*.example.com",
      "http://localhost:3000",
    ]);
    expect(parseEmbedOrigins([])).toEqual([]);
  });
  it("lehnt Header-Injection, Pfade, Schemata und Wildcards ab", () => {
    const bad = [
      "https://a.com; script-src *",
      "https://a.com b.com",
      "https://a.com\r\nSet-Cookie: x=1",
      "https://a.com\n",
      "https://a.com,https://b.com",
      "javascript:alert(1)",
      "*",
      "https://*",
      "https://*.com",
      "https://a.com/",
      "https://a.com/pfad",
      "http://example.com",
      "https://a.com:0",
      "https://a.com:99999",
      "https://a.com?x",
      "https://user@a.com",
      "'self'",
      "",
      "https://",
      "https://-a.com",
    ];
    for (const b of bad) expect(parseEmbedOrigins([b]), JSON.stringify(b)).toBeNull();
    expect(parseEmbedOrigins("https://a.com")).toBeNull();
    expect(parseEmbedOrigins([1])).toBeNull();
    expect(parseEmbedOrigins(Array(21).fill("https://a.com"))).toBeNull();
  });
});

describe("frameAncestors", () => {
  it("je Richtlinie; off und leere/ungültige Liste = 'none'", () => {
    expect(frameAncestors("off", ["https://a.com"])).toBe("frame-ancestors 'none'");
    expect(frameAncestors("any", [])).toBe("frame-ancestors *");
    expect(frameAncestors("list", ["https://a.com", "https://*.b.org"])).toBe(
      "frame-ancestors https://a.com https://*.b.org",
    );
    expect(frameAncestors("list", [])).toBe("frame-ancestors 'none'");
    expect(frameAncestors("list", ["https://a.com; x"])).toBe("frame-ancestors 'none'");
  });
});
