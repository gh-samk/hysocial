import { themes, type media } from "@hysocial/db";
import type { Viewer } from "../media/domain.ts";

export { dayKey, retentionCutoff, STATS_RETENTION_DAYS } from "@hysocial/db";

type Media = typeof media.$inferSelect;

export const THEMES = themes;
export type Theme = (typeof THEMES)[number];
export const parseTheme = (v: unknown): Theme | null => THEMES.find((t) => t === v) ?? null;

const ACTIVE_DAYS = 30;

/** Kennzahl "aktivePersonen": 1, wenn sich die Person in den letzten 30 Tagen angemeldet hat, sonst 0 (Einzelbesitzer). */
export const activePersons = (lastSessionAt: Date | null, now: Date): 0 | 1 =>
  lastSessionAt && now.getTime() - lastSessionAt.getTime() <= ACTIVE_DAYS * 86_400_000 ? 1 : 0;

// Grob und mit Absicht kurz: bekannte Crawler, Link-Vorschauen, Kommandozeilen- und Headless-Clients.
// shortcut: Heuristik, kein Pflegeaufwand; Fehlzählungen sind bei "ca." Zahlen in Ordnung, bei Bedarf Liste erweitern.
const BOT_UA =
  /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|curl|wget|python-requests|headless/i;

/** Wertet den User-Agent nur aus; er wird nirgends gespeichert oder geloggt. Leer = Bot, unbekannt = Mensch. */
export const isBot = (ua: string | null | undefined) => !ua?.trim() || BOT_UA.test(ua);

// Nur Video, Reel und Podcast werden abgespielt (Variante web); Bilder zählen nur Aufrufe.
const PLAY_VARIANTS = ["web"];

export type CountInput = {
  media: Pick<Media, "id" | "ownerId" | "visibility" | "status">;
  viewer: Viewer;
  /** Gültige Freigabe (Passwort-Cookie bzw. Dateisignatur) für genau dieses Medium. */
  unlocked: boolean;
  embed: boolean;
  statsEnabled: boolean;
  /** Nur bei Dateiabrufen: Variante, Methode und Range-Header. Ohne `file` ist es ein Seitenaufruf. */
  file?: { variant: string; method: string; range: string | undefined };
};

/**
 * Zählt dieser Zugriff? Nur fertige public/unlisted-Medien (password nur freigegeben), nie für den Besitzer, nie im
 * Embed, nie bei ausgeschalteter Statistik. Datei: nur GET der Variante web und nur vom Anfang (kein Range
 * oder `bytes=0-…`), sonst zählte jede Vorspul-Anfrage eines Players mit.
 */
export function shouldCount(i: CountInput): boolean {
  if (!i.statsEnabled || i.embed || i.media.status !== "ready") return false;
  if (i.viewer?.ownerId === i.media.ownerId) return false;
  const visible =
    i.media.visibility === "public" ||
    i.media.visibility === "unlisted" ||
    (i.media.visibility === "password" && i.unlocked);
  if (!visible) return false;
  if (!i.file) return true;
  return (
    i.file.method === "GET" &&
    PLAY_VARIANTS.includes(i.file.variant) &&
    (i.file.range === undefined || /^bytes=0-\d*$/.test(i.file.range))
  );
}
