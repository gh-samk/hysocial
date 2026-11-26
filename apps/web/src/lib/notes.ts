import type { EditError } from "./media.ts";

/** Grenzen wie normalizeNote in apps/api/src/notes-domain.ts. */
export const NOTE_MAX = 200;
export const NOTE_MAX_LINES = 6;
export const NOTE_VISIBILITIES = ["public", "unlisted", "private"] as const;
export type NoteVisibility = (typeof NOTE_VISIBILITIES)[number];

/** Gedanke in der Liste; id und visibility nur aus der Verwaltungs-API (Besitzer). */
export type NoteData = {
  publicId: string;
  body: string;
  createdAt: string;
  id?: string;
  visibility?: NoteVisibility;
  /** Nur Verwaltung: Herkunft (wie bei Beiträgen); draft = von KI angelegt und noch privat. */
  createdVia?: "user" | "ai";
  createdBy?: { via: "user" | "ai"; tokenName?: string | null };
  draft?: boolean;
};
export type NotePage = { items: NoteData[]; nextCursor: string | null; draftCount?: number };

const clean = (s: string) => s.replace(/\r\n?/g, "\n").normalize("NFC").trim();

/** Unicode-Zeichen (Codepunkte, nicht UTF-16) des NFC-normalisierten, getrimmten Textes, wie der Server zählt. */
export const noteChars = (s: string) => [...clean(s)].length;

/** Fehler des Textes; null = gültig. Die Prüfung der Steuerzeichen bleibt beim Server. */
export function validateNote(s: string): EditError | null {
  const chars = noteChars(s);
  if (chars < 1) return { key: "composer.empty" };
  if (chars > NOTE_MAX)
    return { key: "composer.tooLong", params: { over: chars - NOTE_MAX, max: NOTE_MAX } };
  if (clean(s).split("\n").length > NOTE_MAX_LINES)
    return { key: "composer.tooManyLines", params: { max: NOTE_MAX_LINES } };
  return null;
}

export const noteHref = (publicId: string, locale: string) => `/n/${publicId}?lang=${locale}`;
