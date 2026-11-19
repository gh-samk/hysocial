import type { ApiResult } from "./client.ts";

/** Auswertung einer Aktion, die Re-Auth verlangen kann (apps/api/src/reauth.ts: `403 {error:"reauth"}`). */
export type ReauthStep =
  | { kind: "done"; result: ApiResult } // Aktion lief; Erfolg oder anderer Fehler (400, 409, 5xx, Netz) wertet der Aufrufer
  | { kind: "need" } // ohne Passwort abgelehnt: Dialog öffnen
  | { kind: "wrong" } // mit Passwort abgelehnt: Passwort falsch
  | { kind: "limited"; minutes: number }; // 429 des Anmelde-Limits

/** `password` ist das mitgeschickte Passwort (leer/undefined: erster Versuch ohne). */
export function reauthStep(r: ApiResult, password?: string): ReauthStep {
  if (r.status === 403 && r.data.error === "reauth")
    return password ? { kind: "wrong" } : { kind: "need" };
  // "busy" (Parallelitätsdeckel) ist kein Limit mit Minuten: der Aufrufer zeigt die allgemeine Meldung
  if (r.status === 429 && r.data.error !== "busy")
    return { kind: "limited", minutes: Number(r.data.minutes ?? 1) };
  return { kind: "done", result: r };
}

/** Rückgabe des Dialogs an den Aufrufer (Spezifikation 2.1, `expired` = Sitzung zu alt und kein Passwort vorhanden). */
export type DialogResult =
  | { ok: true }
  | { ok: false; reason: "wrong" | "expired" | "rateLimited" | "network"; minutes?: number };

export function dialogResult(step: ReauthStep): DialogResult {
  switch (step.kind) {
    case "done":
      return step.result.status === 0 ? { ok: false, reason: "network" } : { ok: true };
    case "wrong":
      return { ok: false, reason: "wrong" };
    case "need":
      return { ok: false, reason: "expired" };
    case "limited":
      return { ok: false, reason: "rateLimited", minutes: step.minutes };
  }
}
