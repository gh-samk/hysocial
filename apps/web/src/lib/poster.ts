import type { Key } from "@hysocial/i18n";
import { post } from "./client.ts";
import type { MediaFile, MediaItem, MediaType } from "./media.ts";

/** Grenzen wie apps/api/src/media/poster.ts (Server prüft Typ, Größe und Breite selbst). */
export const POSTER_MAX_MB = 5;
export const POSTER_ACCEPT = "image/jpeg,image/png,image/webp";
const POSTER_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export type PosterType = Extract<MediaType, "video" | "reel">;
export const hasPoster = (type: MediaType): type is PosterType =>
  type === "video" || type === "reel";

/** Zielformat, Mindestbreite (Pixel) und Höchstgröße (MB) je Typ; die Vorschau steht im harten Format. */
export const posterSpec = (type: PosterType) =>
  type === "reel"
    ? { ratio: "9:16", css: "9 / 16", ar: 9 / 16, min: 360, max: POSTER_MAX_MB }
    : { ratio: "16:9", css: "16 / 9", ar: 16 / 9, min: 640, max: POSTER_MAX_MB };

/** Fehlertext zu einer abgelehnten Datei (vor dem Upload geprüft) oder zur Antwort des Servers. */
export function posterErrorKey(code: unknown, status = 0): Key {
  if (code === "too_small") return "poster.errSmall";
  if (code === "too_large" || status === 413) return "poster.errBig";
  if (code === "bad_format" || status === 400 || status === 415) return "poster.errFormat";
  return "media.saveError";
}

/** Datei vor dem Upload prüfen: Typ und Größe (Breite und Zuschnitt prüft der Server). */
export function checkPosterFile(file: { type: string; size: number }): Key | null {
  if (!POSTER_TYPES.has(file.type)) return "poster.errFormat";
  if (file.size > POSTER_MAX_MB * 1024 * 1024) return "poster.errBig";
  return null;
}

const KNOWN: [number, number][] = [
  [1, 1],
  [4, 3],
  [3, 2],
  [16, 9],
  [9, 16],
  [5, 4],
  [3, 4],
  [2, 3],
];
/** Benanntes Seitenverhältnis (3:2, 4:3 ...), sonst Dezimalzahl, für den Hinweis "anderes Format". */
export function ratioLabel(w: number, h: number): string {
  const r = w / h;
  const hit = KNOWN.find(([x, y]) => Math.abs(r - x / y) < 0.03);
  return hit ? hit.join(":") : `${r.toFixed(2)}:1`;
}

/** Zeit im Video als m:ss für Schieberegler und aria-valuetext. */
export const clock = (sec: number) =>
  `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

export type PosterResult =
  | { ok: true; detail: MediaItem & { files: MediaFile[] }; ratioMismatch: boolean }
  | { ok: false; status: number; key: Key };

const done = (r: { status: number; data: Record<string, unknown> }): PosterResult =>
  r.status === 200
    ? {
        ok: true,
        detail: r.data as unknown as MediaItem & { files: MediaFile[] },
        ratioMismatch: r.data.ratioMismatch === true,
      }
    : { ok: false, status: r.status, key: posterErrorKey(r.data.error, r.status) };

/** PUT mit dem Bild als Body (kein JSON; die API liest die Bytes). */
export async function uploadPoster(id: string, file: File, csrf: string): Promise<PosterResult> {
  try {
    const res = await fetch(`/api/media/${id}/poster`, {
      method: "PUT",
      credentials: "same-origin",
      headers: { "content-type": file.type, "x-csrf-token": csrf },
      body: file,
    });
    return done({
      status: res.status,
      data: (await res.json().catch(() => ({}))) as Record<string, unknown>,
    });
  } catch {
    return { ok: false, status: 0, key: "media.saveError" };
  }
}

export const pickPosterFrame = async (id: string, t: number, csrf: string) =>
  done(await post(`/api/media/${id}/poster/frame`, { t }, csrf));

export const resetPoster = async (id: string, csrf: string) =>
  done(await post(`/api/media/${id}/poster`, undefined, csrf, "DELETE"));
