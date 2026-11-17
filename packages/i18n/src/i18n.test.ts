import { describe, expect, it } from "vitest";
import { createT, messages, pickLocale } from "./index.ts";

const flat = (o: object, prefix = ""): Record<string, string> =>
  Object.entries(o).reduce(
    (acc, [k, v]) =>
      typeof v === "string"
        ? { ...acc, [prefix + k]: v }
        : { ...acc, ...flat(v as object, `${prefix}${k}.`) },
    {},
  );
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("Sprachdateien", () => {
  const de = flat(messages.de);
  const en = flat(messages.en);

  it("de und en haben identische Schlüssel", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it("kein leerer Text, gleiche Platzhalter je Schlüssel", () => {
    for (const [key, value] of Object.entries(de)) {
      expect(value.trim(), key).not.toBe("");
      expect(en[key]?.trim(), key).not.toBe("");
      expect(placeholders(en[key]!), key).toEqual(placeholders(value));
    }
  });
});

describe("pickLocale", () => {
  it.each([
    ["en-US,en;q=0.9,de;q=0.8", "en"],
    ["de-DE,de;q=0.9", "de"],
    ["fr-FR,fr;q=0.9,en;q=0.5", "en"],
    ["de;q=0.2,en;q=0.9", "en"],
    ["fr", "de"],
    ["", "de"],
    [null, "de"],
    ["en;q=0", "de"],
    ["de;q=0.2, en; q=0.9", "en"],
  ])("%s -> %s", (header, expected) => {
    expect(pickLocale(header, "de")).toBe(expected);
  });

  it("nutzt den Instanz-Standard, wenn nichts passt", () => {
    expect(pickLocale("fr", "en")).toBe("en");
  });
});

describe("createT", () => {
  it("ersetzt Platzhalter und fällt bei fehlendem Schlüssel auf den Schlüssel zurück", () => {
    expect(createT("de")("errors.rateLimited", { minutes: 5 })).toContain("5 Minuten");
    expect(createT("en")("setup.stepOf", { current: 2, total: 3 })).toBe("Step 2 of 3");
    expect(createT("en")("nope" as never)).toBe("nope");
  });
});
