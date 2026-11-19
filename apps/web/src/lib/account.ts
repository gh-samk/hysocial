import type { Key } from "@hysocial/i18n";
import type { ApiResult } from "./client.ts";

/** Antwort von GET /api/auth/credentials (nur Metadaten; createdAt als ISO-Text). */
export type Credential = {
  id: string;
  type: "passkey" | "password";
  label: string | null;
  createdAt: string;
};

/** Grenze wie `label` bei POST /api/auth/passkey/register. */
export const PASSKEY_LABEL_MAX = 40;
export const passkeyLabelError = (label: string): Key | null =>
  label.trim().length > PASSKEY_LABEL_MAX ? "account.passkeyLabelLong" : null;

/** Die Letzte bleibt: die API antwortet sonst 409 `last_credential`, die Oberfläche bietet es gar nicht erst an. */
export const canRemove = (items: readonly Credential[]) => items.length > 1;
export const hasPassword = (items: readonly Credential[]) =>
  items.some((c) => c.type === "password");

export type RemoveOutcome = "removed" | "last" | "unauthorized" | "error";

/** DELETE /api/auth/credentials/:id nach der Re-Auth; 404 = schon weg, zählt als entfernt. */
export function removeOutcome({ status, data }: ApiResult): RemoveOutcome {
  if (status === 204 || status === 404) return "removed";
  if (status === 409 && data.error === "last_credential") return "last";
  if (status === 401) return "unauthorized";
  return "error";
}

/** Anzeigename in der Liste, im Entfernen-Dialog und im aria-label. */
export const credentialName = (c: Credential, unnamed: string, password: string) =>
  c.type === "password" ? password : c.label?.trim() || unnamed;
