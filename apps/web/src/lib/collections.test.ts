import { describe, expect, it } from "vitest";
import {
  MAX_ITEMS,
  addItems,
  addTags,
  cleanTag,
  hiddenFromVisitors,
  move,
  normalizeTag,
  parseOrigins,
  sameOrder,
  validateCollection,
} from "./collections.ts";

const row = (id: string) => ({ id });

describe("move", () => {
  const list = ["a", "b", "c"];
  it("tauscht mit dem Nachbarn und meldet die neue Position", () => {
    expect(move(list, 1, -1)).toEqual({ list: ["b", "a", "c"], index: 0 });
    expect(move(list, 1, 1)).toEqual({ list: ["a", "c", "b"], index: 2 });
    expect(list).toEqual(["a", "b", "c"]); // Eingabe bleibt unverändert
  });
  it("am Rand bleibt dieselbe Liste", () => {
    expect(move(list, 0, -1).list).toBe(list);
    expect(move(list, 2, 1).list).toBe(list);
    expect(move([], 0, 1).list).toEqual([]);
    expect(move(["x"], 0, -1).index).toBe(0);
  });
});

describe("addItems / sameOrder", () => {
  it("hängt hinten an, ohne Duplikate (auch innerhalb der Auswahl)", () => {
    const r = addItems([row("a")], [row("b"), row("a"), row("b"), row("c")]);
    expect(r.list.map((i) => i.id)).toEqual(["a", "b", "c"]);
    expect(r.added.map((i) => i.id)).toEqual(["b", "c"]);
  });
  it("hält das Limit ein", () => {
    const full = Array.from({ length: MAX_ITEMS }, (_, i) => row(`m${i}`));
    expect(addItems(full, [row("neu")]).added).toEqual([]);
    expect(addItems(full.slice(1), [row("x"), row("y")]).added).toEqual([row("x")]);
  });
  it("sameOrder vergleicht die Reihenfolge", () => {
    expect(sameOrder([row("a"), row("b")], [row("a"), row("b")])).toBe(true);
    expect(sameOrder([row("a"), row("b")], [row("b"), row("a")])).toBe(false);
    expect(sameOrder([row("a")], [])).toBe(false);
  });
});

describe("hiddenFromVisitors (wie collectionShows der API)", () => {
  const vis = ["public", "unlisted", "password", "private"] as const;
  it("Matrix für fertige Beiträge", () => {
    const hidden = (c: "public" | "unlisted" | "private") =>
      vis.map((visibility) => hiddenFromVisitors(c, { visibility, status: "ready" }));
    expect(hidden("public")).toEqual([false, true, true, true]);
    expect(hidden("unlisted")).toEqual([false, false, true, true]);
    expect(hidden("private")).toEqual([false, false, false, false]);
  });
  it("unfertige Beiträge sieht niemand", () => {
    expect(hiddenFromVisitors("public", { visibility: "public", status: "processing" })).toBe(true);
  });
});

describe("validateCollection", () => {
  it("Titel Pflicht, Grenzen wie die API (200 / 5000)", () => {
    expect(validateCollection({ title: "  ", description: "" }).title?.key).toBe(
      "collection.errorTitleRequired",
    );
    expect(validateCollection({ title: "a".repeat(200), description: "b".repeat(5000) })).toEqual(
      {},
    );
    const e = validateCollection({ title: "a".repeat(201), description: "b".repeat(5001) });
    expect(e.title).toEqual({ key: "collection.errorTitleLong", params: { max: 200 } });
    expect(e.description?.params?.max).toBe(5000);
  });
});

describe("Tags", () => {
  it("normalizeTag wie die API", () => {
    expect(normalizeTag("  Mein  Tag ")).toBe("mein-tag");
    expect(normalizeTag("Café")).toBe("café");
    expect(normalizeTag("日本語2")).toBe("日本語2");
    expect(normalizeTag("a".repeat(40))).not.toBeNull();
    for (const bad of [
      "",
      "   ",
      "a/b",
      'a"b',
      "<b>",
      "a_b",
      "a.b",
      "😀",
      "a\u0000b",
      "a".repeat(41),
    ])
      expect(normalizeTag(bad), bad).toBeNull();
  });
  it("cleanTag entfernt Unzulässiges und liefert nur, was die API annimmt", () => {
    expect(cleanTag("Große Berge")).toEqual({ tag: "große-berge" });
    expect(cleanTag("a!b")).toEqual({ tag: "ab" });
    expect(cleanTag("!!!")).toEqual({ error: "empty" });
    expect(cleanTag("a".repeat(41))).toEqual({ error: "long" });
    for (const raw of ["Foo Bar", "x_y.z", "ÄÖÜ", "é", "a  b"]) {
      const c = cleanTag(raw);
      expect("tag" in c && normalizeTag(c.tag) === c.tag, raw).toBe(true);
    }
  });
  it("addTags: Komma-Einfügen, Duplikate still ignoriert, Fehler bleiben stehen", () => {
    const r = addTags(["a"], "a, B c, !!!, d");
    expect(r.tags).toEqual(["a", "b-c", "d"]);
    expect(r.added).toEqual([
      { tag: "b-c", from: "B c" },
      { tag: "d", from: "d" },
    ]);
    expect(r.duplicates).toEqual(["a"]);
    expect(r.rest).toBe("!!!");
    expect(r.error).toBe("empty");
  });
  it("addTags: Limit und Eingabe der Rest-Fehler", () => {
    const ten = Array.from({ length: 10 }, (_, i) => `t${i}`);
    const r = addTags(ten, "neu");
    expect(r.tags).toEqual(ten);
    expect(r.full).toBe(true);
    expect(addTags([], "a".repeat(41)).error).toBe("long");
    expect(addTags([], " , ,").tags).toEqual([]);
    expect(addTags([], "a, a").tags).toEqual(["a"]);
  });
});

describe("parseOrigins (wie parseEmbedOrigins der API)", () => {
  const keys = (text: string) => parseOrigins(text).errors.map((e) => `${e.line}:${e.key}`);
  it("nimmt gültige Ursprünge, klein geschrieben und ohne Duplikate", () => {
    const r = parseOrigins(
      "https://beispiel.de\nHTTPS://Beispiel.DE\n\n https://*.beispiel.de \nhttps://a.de:8443\nhttp://localhost:3000\r\n",
    );
    expect(r.errors).toEqual([]);
    expect(r.origins).toEqual([
      "https://beispiel.de",
      "https://*.beispiel.de",
      "https://a.de:8443",
      "http://localhost:3000",
    ]);
  });
  it("meldet jede Fehlzeile mit Zeilennummer und Grund", () => {
    expect(keys("beispiel.de")).toEqual(["1:share.originInvalid"]);
    expect(keys("javascript:alert(1)")).toEqual(["1:share.originInvalid"]);
    expect(keys("https://a.de b.de")).toEqual(["1:share.originInvalid"]);
    expect(keys("https://a.de;https://b.de")).toEqual(["1:share.originInvalid"]);
    expect(keys("https://a.de,https://b.de")).toEqual(["1:share.originInvalid"]);
    expect(keys("http://beispiel.de")).toEqual(["1:share.originNotHttps"]);
    expect(keys("https://a.de/x")).toEqual(["1:share.originPath"]);
    expect(keys("https://a.de?x=1")).toEqual(["1:share.originPath"]);
    expect(keys("https://a.de#x")).toEqual(["1:share.originPath"]);
    expect(keys("*")).toEqual(["1:share.originWildcard"]);
    expect(keys("https://a.*.de")).toEqual(["1:share.originWildcard"]);
    expect(keys("https://a.de:99999")).toEqual(["1:share.originInvalid"]);
    expect(keys("ok\nhttps://a.de\n\nhttp://b.de")).toEqual([
      "1:share.originInvalid",
      "4:share.originNotHttps",
    ]);
  });
  it("Grenzen der API: höchstens 20 Adressen, höchstens 255 Zeichen", () => {
    const many = Array.from({ length: 21 }, (_, i) => `https://s${i}.de`).join("\n");
    expect(parseOrigins(many).origins).toHaveLength(20);
    expect(keys(many)).toEqual(["21:share.originInvalid"]);
    expect(keys(`https://${"a".repeat(250)}.de`)).toEqual(["1:share.originInvalid"]);
  });
  it("leere Eingabe: nichts, keine Fehler", () => {
    expect(parseOrigins("  \n\n")).toEqual({ origins: [], errors: [] });
  });
});
