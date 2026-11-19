import { describe, expect, it } from "vitest";
import {
  PASSKEY_LABEL_MAX,
  canRemove,
  credentialName,
  hasPassword,
  passkeyLabelError,
  removeOutcome,
  type Credential,
} from "./account.ts";

const c = (type: Credential["type"], label: string | null = null): Credential => ({
  id: crypto.randomUUID(),
  type,
  label,
  createdAt: "2026-01-01T00:00:00.000Z",
});

describe("Passkey entfernen", () => {
  it("die letzte Anmeldemöglichkeit bleibt", () => {
    expect(canRemove([c("password")])).toBe(false);
    expect(canRemove([c("passkey")])).toBe(false);
    expect(canRemove([c("password"), c("passkey")])).toBe(true);
    expect(canRemove([])).toBe(false);
  });

  it("ordnet API-Antworten zu: 204 und 404 entfernt, 409 last_credential, 401, Rest Fehler", () => {
    expect(removeOutcome({ status: 204, data: {} })).toBe("removed");
    expect(removeOutcome({ status: 404, data: { error: "not_found" } })).toBe("removed");
    expect(removeOutcome({ status: 409, data: { error: "last_credential" } })).toBe("last");
    expect(removeOutcome({ status: 409, data: {} })).toBe("error");
    expect(removeOutcome({ status: 401, data: {} })).toBe("unauthorized");
    for (const status of [0, 400, 403, 429, 500])
      expect(removeOutcome({ status, data: {} })).toBe("error");
  });
});

describe("Liste", () => {
  it("erkennt ein Passwort und benennt Zeilen", () => {
    expect(hasPassword([c("passkey")])).toBe(false);
    expect(hasPassword([c("passkey"), c("password")])).toBe(true);
    expect(credentialName(c("passkey", " Laptop "), "ohne", "Passwort")).toBe("Laptop");
    expect(credentialName(c("passkey", "  "), "ohne", "Passwort")).toBe("ohne");
    expect(credentialName(c("password", "egal"), "ohne", "Passwort")).toBe("Passwort");
  });

  it("Name höchstens 40 Zeichen (getrimmt)", () => {
    expect(passkeyLabelError("x".repeat(PASSKEY_LABEL_MAX))).toBeNull();
    expect(passkeyLabelError(` ${"x".repeat(PASSKEY_LABEL_MAX)} `)).toBeNull();
    expect(passkeyLabelError("x".repeat(PASSKEY_LABEL_MAX + 1))).toBe("account.passkeyLabelLong");
  });
});
