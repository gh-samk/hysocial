import { describe, expect, it } from "vitest";
import { signFile, verifyFile } from "./signing.ts";

const env = { SESSION_SECRET: "secret-secret-secret-1" };
const NOW = 1_700_000_000_000;

describe("Datei-Signaturen", () => {
  const { exp, sig } = signFile(env, "abcdefghijklmnop", "web", NOW);
  it("gültig", () =>
    expect(verifyFile(env, "abcdefghijklmnop", "web", { exp, sig }, NOW)).toBe(true));
  it("abgelaufen", () => {
    expect(verifyFile(env, "abcdefghijklmnop", "web", { exp, sig }, Number(exp) * 1000)).toBe(
      false,
    );
    expect(verifyFile(env, "abcdefghijklmnop", "web", { exp, sig }, Number(exp) * 1000 - 1)).toBe(
      true,
    );
  });
  it("manipuliert: Ablauf, Signatur, anderes Medium, andere Variante, anderer Schlüssel", () => {
    expect(
      verifyFile(env, "abcdefghijklmnop", "web", { exp: String(Number(exp) + 1), sig }, NOW),
    ).toBe(false);
    expect(verifyFile(env, "abcdefghijklmnop", "web", { exp, sig: sig.slice(1) + "x" }, NOW)).toBe(
      false,
    );
    expect(verifyFile(env, "bbcdefghijklmnop", "web", { exp, sig }, NOW)).toBe(false);
    expect(verifyFile(env, "abcdefghijklmnop", "original", { exp, sig }, NOW)).toBe(false);
    expect(
      verifyFile(
        { SESSION_SECRET: "other-secret-other-1" },
        "abcdefghijklmnop",
        "web",
        { exp, sig },
        NOW,
      ),
    ).toBe(false);
  });
  it("fehlende oder ungültige Parameter", () => {
    expect(verifyFile(env, "abcdefghijklmnop", "web", {}, NOW)).toBe(false);
    expect(verifyFile(env, "abcdefghijklmnop", "web", { exp: "1e12", sig }, NOW)).toBe(false);
    expect(verifyFile(env, "abcdefghijklmnop", "web", { exp, sig: "" }, NOW)).toBe(false);
  });
});
