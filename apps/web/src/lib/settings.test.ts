import { describe, expect, it } from "vitest";
import {
  NAME_MAX,
  THEMES,
  parseTheme,
  isLastType,
  linkKind,
  profileInvalid,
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
  bio: "",
  links: [],
  imagesEnabled: true,
  reelsEnabled: true,
  videosEnabled: true,
  podcastsEnabled: true,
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

describe("Profil und Inhaltsarten", () => {
  it("sitePatch: Bio und Links getrimmt, leere Linkzeilen fallen weg, Änderung am Link zählt", () => {
    expect(sitePatch(saved, { ...saved, bio: "  " })).toEqual({});
    expect(sitePatch(saved, { ...saved, links: [{ url: " ", label: "" }] })).toEqual({});
    expect(
      sitePatch(saved, { ...saved, links: [{ url: " https://a.de/ ", label: " Ich " }] }),
    ).toEqual({ links: [{ url: "https://a.de/", label: "Ich" }] });
    expect(sitePatch(saved, { ...saved, reelsEnabled: false })).toEqual({ reelsEnabled: false });
  });
  it("linkKind: http(s) mit Host, mailto mit Adresse, sonst ungültig", () => {
    expect(linkKind("https://example.org/x")).toBe("web");
    expect(linkKind("mailto:me@example.org")).toBe("mail");
    for (const bad of [
      "",
      "javascript:alert(1)",
      "https://u:p@example.org",
      "ftp://a.b",
      "mailto:",
      "a b",
      "example.org",
    ])
      expect(linkKind(bad)).toBeNull();
  });
  it("profileInvalid: Bio über 300 Zeichen, ungültige Adresse, zu lange Beschriftung", () => {
    expect(profileInvalid({ bio: "x".repeat(300), links: [] })).toBe(false);
    expect(profileInvalid({ bio: "x".repeat(301), links: [] })).toBe(true);
    expect(profileInvalid({ bio: "", links: [{ url: "nope", label: "" }] })).toBe(true);
    expect(
      profileInvalid({ bio: "", links: [{ url: "https://a.de", label: "l".repeat(41) }] }),
    ).toBe(true);
    expect(profileInvalid({ bio: "", links: [{ url: "", label: "" }] })).toBe(false);
  });
  it("isLastType: nur der einzige eingeschaltete Schalter", () => {
    expect(isLastType(saved, "imagesEnabled")).toBe(false);
    const one = {
      ...saved,
      imagesEnabled: false,
      reelsEnabled: false,
      videosEnabled: false,
      podcastsEnabled: false,
      notesEnabled: true,
    };
    expect(isLastType(one, "notesEnabled")).toBe(true);
    expect(isLastType(one, "imagesEnabled")).toBe(false);
  });
});
