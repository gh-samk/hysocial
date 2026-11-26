import type { Key } from "@hysocial/i18n";

/** Formen von /api/settings/ai/* (apps/api/src/mcp/settings.ts). */
export type Scope = "read" | "draft" | "publish";
export type TokenStatus = "active" | "expired" | "revoked";
export type TokenDto = {
  id: string;
  name: string;
  scope: Scope;
  last4: string;
  status: TokenStatus;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
};
export type ActivityDto = {
  id: string;
  at: string;
  tool: string;
  result: "ok" | "denied" | "error";
  meta: Record<string, unknown> | null;
  tokenName: string;
};

export const TOKEN_NAME_MAX = 60; // wie TOKEN_NAME_MAX der API
export const EXPIRIES = [30, 90, 365, null] as const;
export type Expiry = (typeof EXPIRIES)[number];
export const EXPIRY_KEY: Record<string, Key> = {
  "30": "ai.exp30",
  "90": "ai.exp90",
  "365": "ai.exp365",
  null: "ai.expNever",
};

/** Berechtigungsstufen: Standard ist "Entwürfe", die höchste Stufe ist nur hier wählbar und trägt die Warnung. */
export const SCOPES = [
  ["read", "eye", "ai.permRead", "ai.permReadHelp"],
  ["draft", "pencil", "ai.permDraft", "ai.permDraftHelp"],
  ["publish", "worldUpload", "ai.permPublish", "ai.permPublishHelp"],
] as const;
export const DEFAULT_SCOPE: Scope = "draft";

export const mcpUrl = (origin: string) => `${origin}/mcp`;

/** Beispiel für Clients ohne eigene Header-Unterstützung (mcp-remote), wie in docs/de/mcp.md. */
export const configSnippet = (url: string) =>
  JSON.stringify(
    {
      mcpServers: {
        hysocial: {
          command: "npx",
          args: ["mcp-remote", url, "--header", "Authorization: Bearer ${HYSOCIAL_KEY}"],
          env: { HYSOCIAL_KEY: "hsmcp_..." },
        },
      },
    },
    null,
    2,
  );

const TYPE_KEY: Record<string, Key> = {
  image: "media.typeImage",
  reel: "media.typeReel",
  video: "media.typeVideo",
  podcast: "media.typePodcast",
};
const REASON_KEY: Record<string, Key> = {
  too_large: "ai.denyBig",
  daily_upload_limit: "ai.denyLimit",
};

/** Details einer Zeile im Protokoll (Texte setzt die Oberfläche): Upload mit Art und Größe, Grund einer Ablehnung. */
export function activityDetail(a: Pick<ActivityDto, "meta">): {
  upload?: { type: Key | string; bytes: number };
  reason?: Key | string;
  /** true: der Grund ist ein bekannter Schlüssel (übersetzen), sonst technischer Code (unverändert zeigen). */
  known: boolean;
} {
  const m = a.meta ?? {};
  const reason =
    typeof m.reason === "string"
      ? (REASON_KEY[m.reason] ?? m.reason)
      : typeof m.required === "string"
        ? "ai.denyScope"
        : undefined;
  return {
    upload:
      typeof m.type === "string" && typeof m.bytes === "number"
        ? { type: TYPE_KEY[m.type] ?? m.type, bytes: m.bytes }
        : undefined,
    reason,
    known:
      reason !== undefined &&
      Object.values({ ...REASON_KEY, scope: "ai.denyScope" }).includes(reason as Key),
  };
}
