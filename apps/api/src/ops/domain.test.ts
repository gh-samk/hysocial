import { describe, expect, it } from "vitest";
import {
  activePersons,
  dayKey,
  isBot,
  parseTheme,
  retentionCutoff,
  shouldCount,
  THEMES,
  type CountInput,
} from "./domain.ts";

describe("isBot", () => {
  it.each([
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    "Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148",
    "TotallyUnknownClient/1.0",
  ])("Mensch: %s", (ua) => expect(isBot(ua)).toBe(false));

  it.each([
    undefined,
    null,
    "",
    "   ",
    "curl/8.4.0",
    "Wget/1.21",
    "python-requests/2.31",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "facebookexternalhit/1.1",
    "Slackbot-LinkExpanding 1.0",
    "Mozilla/5.0 HeadlessChrome/120",
    "UptimeMonitor/2",
    "Yahoo! Slurp",
  ])("Bot: %s", (ua) => expect(isBot(ua)).toBe(true));
});

describe("shouldCount", () => {
  const base: CountInput = {
    media: { id: "m1", ownerId: "o1", visibility: "public", status: "ready" },
    viewer: null,
    unlocked: false,
    embed: false,
    statsEnabled: true,
  };
  const file = (range?: string, variant = "web", method = "GET") => ({
    ...base,
    file: { variant, method, range },
  });
  const media = (
    visibility: CountInput["media"]["visibility"],
    status: CountInput["media"]["status"] = "ready",
  ) => ({
    ...base,
    media: { id: "m1", ownerId: "o1", visibility, status },
  });

  it("Seitenaufruf: Sichtbarkeit x Status x Freigabe", () => {
    expect(shouldCount(base)).toBe(true);
    expect(shouldCount(media("unlisted"))).toBe(true);
    expect(shouldCount(media("private"))).toBe(false);
    expect(shouldCount(media("password"))).toBe(false);
    expect(shouldCount({ ...media("password"), unlocked: true })).toBe(true);
    expect(shouldCount({ ...media("private"), unlocked: true })).toBe(false);
    for (const status of ["uploading", "processing", "failed"] as const)
      expect(shouldCount(media("public", status))).toBe(false);
  });

  it("nie für den Besitzer, im Embed oder bei ausgeschalteter Statistik", () => {
    expect(shouldCount({ ...base, viewer: { ownerId: "o1" } })).toBe(false);
    expect(shouldCount({ ...base, viewer: { ownerId: "anderer" } })).toBe(true);
    expect(shouldCount({ ...base, embed: true })).toBe(false);
    expect(shouldCount({ ...base, statsEnabled: false })).toBe(false);
    expect(shouldCount({ ...file(), embed: true })).toBe(false);
  });

  it("Datei: nur GET, nur web, nur vom Anfang", () => {
    expect(shouldCount(file())).toBe(true);
    expect(shouldCount(file(undefined, "display"))).toBe(false); // Bilder zählen nur Aufrufe
    expect(shouldCount(file("bytes=0-"))).toBe(true);
    expect(shouldCount(file("bytes=0-1023"))).toBe(true);
    expect(shouldCount(file("bytes=1000-"))).toBe(false);
    expect(shouldCount(file("bytes=-500"))).toBe(false);
    expect(shouldCount(file("bytes=0-1,5-6"))).toBe(false);
    expect(shouldCount(file("bytes=00-"))).toBe(false);
    expect(shouldCount(file("sonst"))).toBe(false);
    for (const v of ["original", "thumb", "poster", "cover", "feed"])
      expect(shouldCount(file(undefined, v))).toBe(false);
    expect(shouldCount(file(undefined, "web", "HEAD"))).toBe(false);
  });

  it("Datei eines Passwort-Beitrags nur mit Freigabe", () => {
    expect(shouldCount({ ...file(), ...media("password") })).toBe(false);
    expect(shouldCount({ ...file(), ...media("password"), unlocked: true })).toBe(true);
  });
});

describe("Tage und Aufbewahrung", () => {
  it("dayKey und retentionCutoff (730 Tage) sind UTC", () => {
    expect(dayKey(new Date("2026-06-30T23:59:59Z"))).toBe("2026-06-30");
    expect(dayKey(new Date("2026-07-01T00:00:00Z"))).toBe("2026-07-01");
    expect(retentionCutoff(new Date("2026-07-01T00:00:00Z"))).toBe("2024-07-01");
  });
});

describe("Themes", () => {
  it("nur die festen Namen", () => {
    expect([...THEMES]).toEqual(["standard", "warm", "kontrast"]);
    expect(parseTheme("warm")).toBe("warm");
    for (const bad of ["evil", "", "WARM", null, undefined, 1, "warm; x"])
      expect(parseTheme(bad)).toBeNull();
  });
});

describe("activePersons", () => {
  const now = new Date("2026-11-19T00:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  it("1 bis 30 Tage, sonst 0", () => {
    expect(activePersons(null, now)).toBe(0);
    expect(activePersons(ago(0), now)).toBe(1);
    expect(activePersons(ago(30), now)).toBe(1);
    expect(activePersons(new Date(ago(30).getTime() - 1), now)).toBe(0);
  });
});
