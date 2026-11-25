import { describe, expect, it } from "vitest";
import {
  NAME_MAX,
  THEMES,
  parseTheme,
  sitePatch,
  validateName,
  type InstanceValues,
} from "./settings.ts";

const saved: InstanceValues = {
  title: "Show",
  language: "de",
  theme: "standard",
  statsEnabled: true,
  notesEnabled: false,
  autoplay: true,
};

describe("parseTheme", () => {
  it("kennt nur die festen Farbwelten", () => {
    for (const t of THEMES) expect(parseTheme(t)).toBe(t);
    for (const v of ["neon", "", "WARM", null, undefined, 1, {}, "__proto__"])
      expect(parseTheme(v)).toBeUndefined();
  });
});

describe("validateName", () => {
  it("Pflicht und Obergrenze (120, getrimmt)", () => {
    expect(validateName("  ")).toEqual({ key: "account.errorNameRequired" });
    expect(validateName("a".repeat(NAME_MAX))).toBeNull();
    expect(validateName(` ${"a".repeat(NAME_MAX)} `)).toBeNull();
    expect(validateName("a".repeat(NAME_MAX + 1))).toEqual({
      key: "account.errorNameLong",
      params: { max: NAME_MAX },
    });
  });
});

describe("sitePatch", () => {
  it("sendet nur geänderte Felder", () => {
    expect(sitePatch(saved, saved)).toEqual({});
    expect(sitePatch(saved, { ...saved, theme: "warm" })).toEqual({ theme: "warm" });
    expect(sitePatch(saved, { ...saved, statsEnabled: false, language: "en" })).toEqual({
      statsEnabled: false,
      language: "en",
    });
  });
  it("Leerzeichen am Titelrand sind keine Änderung", () => {
    expect(sitePatch(saved, { ...saved, title: "  Show " })).toEqual({});
    expect(sitePatch(saved, { ...saved, title: " Neu " })).toEqual({ title: "Neu" });
  });
});
