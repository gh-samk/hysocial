import type { collection, media } from "@hysocial/db";

type MediaVisibility = (typeof media.$inferSelect)["visibility"];
type CollectionVisibility = (typeof collection.$inferSelect)["visibility"];

export const MAX_TAGS = 10;
const TAG = /^[\p{L}\p{N}-]{1,40}$/u;

/** NFC, klein, Leerraum → "-"; null, wenn das Ergebnis nicht 1–40 Buchstaben/Ziffern/"-" ist. */
export function normalizeTag(raw: string): string | null {
  const t = raw.normalize("NFC").toLowerCase().normalize("NFC").trim().replace(/\s+/gu, "-");
  return TAG.test(t) ? t : null;
}

/** Alle Tags normalisiert, ohne Duplikate; null bei einem ungültigen Tag oder mehr als 10. */
export function normalizeTags(raw: string[]): string[] | null {
  const out = new Set<string>();
  for (const r of raw) {
    const t = normalizeTag(r);
    if (t === null) return null;
    out.add(t);
  }
  return out.size <= MAX_TAGS ? [...out] : null;
}

const MAX_QUERY = 100;
const MAX_WORDS = 5;

/**
 * FTS5-MATCH-Ausdruck aus freier Eingabe. Nur Buchstaben/Ziffern überleben, jedes Wort steht in
 * Anführungszeichen (kein NEAR/OR/Spaltenfilter/Operator möglich) mit Präfix-*. null = nichts zu suchen.
 */
export function buildMatchQuery(input: string): string | null {
  const words = input
    .slice(0, MAX_QUERY)
    .match(/[\p{L}\p{N}]+/gu)
    ?.slice(0, MAX_WORDS);
  return words?.length ? words.map((w) => `"${w}"*`).join(" ") : null;
}

/** Zeigt eine öffentlich abrufbare Sammlung dieses Medium? password/private nie. */
export function collectionShows(
  collectionVisibility: CollectionVisibility,
  mediaVisibility: MediaVisibility,
): boolean {
  if (collectionVisibility === "public") return mediaVisibility === "public";
  if (collectionVisibility === "unlisted")
    return mediaVisibility === "public" || mediaVisibility === "unlisted";
  return false;
}

const MAX_ORIGINS = 20;
const LABEL = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
// https://host[:port], optional "*."-Präfix (dann mind. zwei weitere Labels); http nur für localhost.
const ORIGIN = new RegExp(
  `^(?:https://(?:\\*\\.(?=${LABEL}\\.))?${LABEL}(?:\\.${LABEL})*|http://localhost)(?::([0-9]{1,5}))?$`,
);

/** Normalisierte, duplikatfreie Ursprungsliste; null, wenn irgendein Eintrag kein reiner Ursprung ist. */
export function parseEmbedOrigins(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length > MAX_ORIGINS) return null;
  const out = new Set<string>();
  for (const v of input) {
    if (typeof v !== "string" || v.length > 255) return null;
    const m = ORIGIN.exec(v.toLowerCase());
    if (!m) return null;
    if (m[1] !== undefined && (Number(m[1]) < 1 || Number(m[1]) > 65535)) return null;
    out.add(v.toLowerCase());
  }
  return [...out];
}

/** Wert des Headers Content-Security-Policy für /embed/*; bei Zweifel 'none'. */
export function frameAncestors(policy: "any" | "list" | "off", origins: unknown): string {
  if (policy === "any") return "frame-ancestors *";
  const list = policy === "list" ? parseEmbedOrigins(origins) : null;
  return list?.length ? `frame-ancestors ${list.join(" ")}` : "frame-ancestors 'none'";
}
