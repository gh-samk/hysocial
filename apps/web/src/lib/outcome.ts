import type { ApiResult } from "./client.ts";
import type { T } from "../components/ui.tsx";

export type Outcome =
  "busy" | "limited" | "unauthorized" | "csrf" | "gone" | "linkInvalid" | "network" | "server";

/** Ordnet eine API-Antwort (Status und error-Code aus apps/api) einer UI-Reaktion zu; Erfolg ist Sache des Aufrufers. */
export function classify({ status, data }: ApiResult): Outcome {
  if (status === 0) return "network";
  if (status === 429) return data.error === "busy" ? "busy" : "limited";
  if (status === 401) return "unauthorized";
  if (status === 403 && data.error === "csrf") return "csrf";
  if (status === 410) return "gone";
  if (status === 400 && data.error === "link_invalid") return "linkInvalid";
  return "server";
}

export const waitMinutes = (r: ApiResult) => Number(r.data.minutes ?? 1);

/** Meldung für die Fehler, die in allen Formularen gleich lauten. */
export function messageFor(t: T, r: ApiResult): string {
  switch (classify(r)) {
    case "busy":
      return t("errors.busy");
    case "limited": {
      const minutes = waitMinutes(r);
      return minutes === 1 ? t("errors.rateLimitedOne") : t("errors.rateLimited", { minutes });
    }
    case "csrf":
      return t("errors.wrongOrigin");
    case "network":
      return t("errors.network");
    default:
      return t("errors.server");
  }
}

/** Wie messageFor, aber im Einrichtungsablauf mit der dort passenden Origin-Meldung. */
export function setupMessage(t: T, r: ApiResult): string {
  return classify(r) === "csrf" ? t("setup.wrongOrigin") : messageFor(t, r);
}

/** Antwort auf das Anlegen: ein veralteter Versuch (Methodenwechsel) zählt nur bei Erfolg, weil das Konto dann existiert und die Codes nur einmal kommen. */
export function settleCreate(stale: boolean, status: number): "adopt" | "ignore" | "handle" {
  if (status === 201) return "adopt";
  return stale ? "ignore" : "handle";
}

/** Token aus einem eingefügten Einrichtungslink (?token=…) oder aus dem bloßen Token; leer, wenn nichts da ist. */
export function setupTokenFrom(input: string): string {
  const v = input.trim();
  try {
    return new URL(v).searchParams.get("token")?.trim() ?? "";
  } catch {
    return v;
  }
}

/** Erst-Check des Einrichtungslinks: Phase und (bei Netz-, Server-, Origin- und Limitfehlern) eine Meldung statt "ungültig". */
export function setupCheckPhase(r: ApiResult): "account" | "gone" | "invalid" {
  if (r.status === 204) return "account";
  if (r.status >= 500) return "account";
  const o = classify(r);
  return o === "gone"
    ? "gone"
    : ["network", "csrf", "busy", "limited"].includes(o)
      ? "account"
      : "invalid";
}
