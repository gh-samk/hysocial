import { describe, expect, it } from "vitest";
import { dialogResult, reauthStep } from "./reauth.ts";

const r = (status: number, data: Record<string, unknown> = {}) => ({ status, data });

describe("reauthStep", () => {
  it("403 reauth ohne Passwort: Dialog öffnen, mit Passwort: falsch", () => {
    expect(reauthStep(r(403, { error: "reauth" }))).toEqual({ kind: "need" });
    expect(reauthStep(r(403, { error: "reauth" }), "")).toEqual({ kind: "need" });
    expect(reauthStep(r(403, { error: "reauth" }), "geheim")).toEqual({ kind: "wrong" });
  });

  it("429 mit Minuten ist ein Limit, busy und fehlende Minuten nicht falsch zugeordnet", () => {
    expect(reauthStep(r(429, { error: "rate_limited", minutes: 7 }), "x")).toEqual({
      kind: "limited",
      minutes: 7,
    });
    expect(reauthStep(r(429, { error: "rate_limited" }))).toEqual({ kind: "limited", minutes: 1 });
    expect(reauthStep(r(429, { error: "busy" }), "x").kind).toBe("done");
  });

  it("alles andere ist Sache des Aufrufers (Erfolg, 409, CSRF-403, 401, Netz)", () => {
    for (const x of [
      r(200),
      r(204),
      r(409, { error: "last_credential" }),
      r(403, { error: "csrf" }),
      r(401),
      r(0),
      r(500),
    ])
      expect(reauthStep(x, "pw")).toEqual({ kind: "done", result: x });
  });
});

describe("dialogResult", () => {
  it("ordnet Schritte den Dialogzuständen zu", () => {
    expect(dialogResult({ kind: "done", result: r(204) })).toEqual({ ok: true });
    expect(dialogResult({ kind: "done", result: r(409) })).toEqual({ ok: true }); // Dialog schließt, Aufrufer zeigt 409
    expect(dialogResult({ kind: "done", result: r(0) })).toEqual({ ok: false, reason: "network" });
    expect(dialogResult({ kind: "wrong" })).toEqual({ ok: false, reason: "wrong" });
    expect(dialogResult({ kind: "need" })).toEqual({ ok: false, reason: "expired" });
    expect(dialogResult({ kind: "limited", minutes: 3 })).toEqual({
      ok: false,
      reason: "rateLimited",
      minutes: 3,
    });
  });
});
