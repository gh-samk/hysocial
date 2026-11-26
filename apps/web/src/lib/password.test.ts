import { describe, expect, it } from "vitest";
import { passwordPair, passwordStrength } from "./password.ts";

describe("passwordStrength", () => {
  it("leer 0, unter 12 Zeichen zu kurz, auch bei vielen Klassen", () => {
    expect(passwordStrength("")).toBe(0);
    expect(passwordStrength("aB3!aB3!aB3")).toBe(1);
  });
  it("eine Klasse schwach, ab zwei okay", () => {
    expect(passwordStrength("aaaaaaaaaaaaaaa")).toBe(2);
    expect(passwordStrength("Waldspaziergang")).toBe(3);
  });
  it("stark ab 16 Zeichen mit drei Klassen oder ab 14 mit vier", () => {
    expect(passwordStrength("Herbst-Nebel-2026-See!")).toBe(4);
    expect(passwordStrength("Abcdefghij1234")).toBe(3); // 14 Zeichen, nur drei Klassen
    expect(passwordStrength("Abcdefghij123!")).toBe(4);
  });
  it("zählt Zeichen, nicht UTF-16-Einheiten", () => {
    expect(passwordStrength("😀".repeat(11))).toBe(1);
    expect(passwordStrength("😀".repeat(12))).toBe(2);
  });
});

describe("passwordPair", () => {
  it("Abgleich erst mit Eingabe im zweiten Feld", () => {
    expect(passwordPair("abc", "").match).toBeNull();
    expect(passwordPair("abc", "ab").match).toBe(false);
    expect(passwordPair("abc", "abc").match).toBe(true);
  });
  it("ok nur ab 12 Zeichen und bei Übereinstimmung", () => {
    expect(passwordPair("abc", "abc").ok).toBe(false);
    expect(passwordPair("a".repeat(12), "a".repeat(11)).ok).toBe(false);
    expect(passwordPair("a".repeat(12), "a".repeat(12)).ok).toBe(true);
    expect(passwordPair("a".repeat(257), "a".repeat(257)).ok).toBe(false);
  });
});
