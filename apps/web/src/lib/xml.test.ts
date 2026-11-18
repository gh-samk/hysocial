import { describe, expect, it } from "vitest";
import { el, esc, tag } from "./xml.ts";

describe("esc", () => {
  it("maskiert & < > \" '", () =>
    expect(esc(`a&b<c>d"e'f`)).toBe("a&amp;b&lt;c&gt;d&quot;e&apos;f"));
  it("]]> kann nichts ausbrechen (kein CDATA, > wird maskiert)", () =>
    expect(esc("x]]>y")).toBe("x]]&gt;y"));
  it("entfernt Steuerzeichen und ungepaarte Surrogate, behält Tab/LF/CR und Emoji", () => {
    expect(esc("a\u0000b\u0008c\u000bd￾e")).toBe("abcde");
    expect(esc("x\ud800y\udc00z")).toBe("xyz");
    expect(esc("a\tb\nc\r😀")).toBe("a\tb\nc\r😀");
  });
  it("100-kB-Text bleibt vollständig", () =>
    expect(esc("&".repeat(100_000))).toHaveLength(500_000));
});

describe("el und tag", () => {
  it("Attribute immer escaped", () =>
    expect(el("a", { href: `x"><script>` }, "t")).toBe(
      `<a href="x&quot;&gt;&lt;script&gt;">t</a>`,
    ));
  it("selbstschließend ohne Inhalt", () => expect(el("b", { n: 1 })).toBe(`<b n="1"/>`));
  it("tag lässt leere Texte ganz weg", () => {
    expect(tag("t", "")).toBe("");
    expect(tag("t", null)).toBe("");
    expect(tag("t", "\u0000")).toBe("");
    expect(tag("t", "a<b")).toBe("<t>a&lt;b</t>");
  });
  it("lehnt ungültige Namen ab", () => {
    expect(() => el("a><b")).toThrow();
    expect(() => el("a", { "x y": "1" })).toThrow();
  });
});
