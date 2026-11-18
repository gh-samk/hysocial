import { describe, expect, it } from "vitest";
import {
  assertTransition,
  canTransition,
  canView,
  publicId,
  PUBLIC_ID,
  typeMatchesProbe,
  type MediaStatus,
} from "./domain.ts";

const visibilities = ["public", "unlisted", "password", "private"] as const;
const OWNER = { ownerId: "o1" };
const STRANGER = { ownerId: "o2" };

describe("canView", () => {
  // [sichtbar für Fremde ohne Signatur, mit Signatur] je Stufe, Status ready
  const expected = {
    public: [true, true],
    unlisted: [true, true],
    password: [false, true],
    private: [false, false],
  } as const;
  for (const visibility of visibilities)
    it(`Matrix ${visibility}`, () => {
      const ready = { ownerId: "o1", visibility, status: "ready" } as const;
      expect(canView(ready, OWNER, false)).toBe(true);
      expect(canView(ready, STRANGER, false)).toBe(expected[visibility][0]);
      expect(canView(ready, null, false)).toBe(expected[visibility][0]);
      expect(canView(ready, STRANGER, true)).toBe(expected[visibility][1]);
      expect(canView(ready, null, true)).toBe(expected[visibility][1]);
      for (const status of ["uploading", "processing", "failed"] as const) {
        const m = { ownerId: "o1", visibility, status };
        expect(canView(m, OWNER, false)).toBe(true);
        expect(canView(m, STRANGER, true)).toBe(false);
        expect(canView(m, null, true)).toBe(false);
      }
    });
});

describe("publicId", () => {
  it("hat 16 Zeichen im Base32-Alphabet und ist eindeutig", () => {
    const ids = new Set(Array.from({ length: 2000 }, publicId));
    expect(ids.size).toBe(2000);
    for (const id of ids) expect(id).toMatch(PUBLIC_ID);
  });
});

describe("Statusübergänge", () => {
  const all: MediaStatus[] = ["uploading", "processing", "ready", "failed"];
  const allowed = new Set([
    "uploading>processing",
    "uploading>failed",
    "processing>ready",
    "processing>failed",
    "failed>processing",
  ]);
  it("erlaubt genau die vorgesehenen", () => {
    for (const a of all)
      for (const b of all) expect(canTransition(a, b)).toBe(allowed.has(`${a}>${b}`));
  });
  it("assertTransition wirft bei ungültigem Übergang", () => {
    expect(() => assertTransition("ready", "uploading")).toThrow("invalid_transition");
    expect(() => assertTransition("processing", "ready")).not.toThrow();
  });
});

describe("typeMatchesProbe", () => {
  it("verlangt passende Inhaltsart", () => {
    expect(typeMatchesProbe("image", "image")).toBe(true);
    expect(typeMatchesProbe("reel", "video")).toBe(true);
    expect(typeMatchesProbe("video", "video")).toBe(true);
    expect(typeMatchesProbe("podcast", "audio")).toBe(true);
    expect(typeMatchesProbe("video", "image")).toBe(false);
    expect(typeMatchesProbe("podcast", "video")).toBe(false);
    expect(typeMatchesProbe("image", null)).toBe(false);
  });
});
