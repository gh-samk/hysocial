import { describe, expect, it } from "vitest";
import { NOTE_MAX, NOTE_MAX_LINES, noteChars, validateNote } from "./notes.ts";

describe("noteChars", () => {
  it("zählt Codepunkte, nicht UTF-16, und trimmt", () => {
    expect(noteChars("  abc \n")).toBe(3);
    expect(noteChars("😀".repeat(5))).toBe(5);
    expect(noteChars("a\r\nb")).toBe(3);
    expect(noteChars("e\u0301")).toBe(1); // NFC wie der Server
  });
});

describe("validateNote", () => {
  it("200 Zeichen gehen, 201 nicht", () => {
    expect(validateNote("a".repeat(NOTE_MAX))).toBeNull();
    expect(validateNote("a".repeat(NOTE_MAX + 1))).toEqual({
      key: "composer.tooLong",
      params: { over: 1, max: NOTE_MAX },
    });
  });
  it("Emoji zählen je Codepunkt (200 gehen, 201 nicht)", () => {
    expect(validateNote("😀".repeat(NOTE_MAX))).toBeNull();
    expect(validateNote("😀".repeat(NOTE_MAX + 1))?.key).toBe("composer.tooLong");
  });
  it("leer oder nur Leerraum ist ungültig", () => {
    expect(validateNote("")).toEqual({ key: "composer.empty" });
    expect(validateNote(" \n ")).toEqual({ key: "composer.empty" });
  });
  it("höchstens 6 Zeilen", () => {
    expect(validateNote(Array(NOTE_MAX_LINES).fill("a").join("\n"))).toBeNull();
    expect(
      validateNote(
        Array(NOTE_MAX_LINES + 1)
          .fill("a")
          .join("\n"),
      ),
    ).toEqual({
      key: "composer.tooManyLines",
      params: { max: NOTE_MAX_LINES },
    });
  });
});
