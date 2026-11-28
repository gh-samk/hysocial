import type { MediaType } from "./media.ts";

export type UploadStatus =
  "waiting" | "uploading" | "paused" | "retrying" | "offline" | "done" | "error";
export type UploadEvent =
  | "start"
  | "pause"
  | "resume"
  | "retrying"
  | "progress"
  | "offline"
  | "online"
  | "success"
  | "fail"
  | "again";
export type UploadError = "tooLarge" | "type" | "empty" | "failed" | "session";

/** Zustandsmaschine eines Uploads; ein nicht vorgesehenes Ereignis lässt den Zustand unverändert. */
const TABLE: Record<UploadStatus, Partial<Record<UploadEvent, UploadStatus>>> = {
  waiting: { start: "uploading", fail: "error" },
  uploading: {
    pause: "paused",
    retrying: "retrying",
    offline: "offline",
    success: "done",
    fail: "error",
  },
  paused: { resume: "uploading" },
  retrying: { progress: "uploading", offline: "offline", success: "done", fail: "error" },
  offline: { online: "uploading", fail: "error" },
  done: {},
  error: { again: "waiting" },
};

export const transition = (s: UploadStatus, e: UploadEvent): UploadStatus => TABLE[s][e] ?? s;

/** Hält die Verbindung (oder versucht es): diese Uploads blockieren den Start des nächsten. */
const ACTIVE: UploadStatus[] = ["uploading", "retrying", "offline"];
export const isActive = (s: UploadStatus) => ACTIVE.includes(s);
/** Beim Verlassen der Seite geht Fortschritt verloren (pausiert) oder bleibt offen. */
export const isUnfinished = (s: UploadStatus) => s !== "done" && s !== "error";

/** Eine Datei zur Zeit, in Auswahlreihenfolge: ID des nächsten wartenden, sonst null. */
export function nextToStart(items: { id: string; status: UploadStatus }[]): string | null {
  if (items.some((i) => isActive(i.status))) return null;
  return items.find((i) => i.status === "waiting")?.id ?? null;
}

export const percent = (sent: number, total: number) =>
  total <= 0 ? 0 : Math.min(100, Math.max(0, Math.floor((sent / total) * 100)));

/** Anzeige höchstens 4-mal pro Sekunde; Anfang und Ende immer. */
export const EMIT_MS = 250;
export const shouldEmit = (lastAt: number, now: number, sent: number, total: number) =>
  sent >= total || sent === 0 || now - lastAt >= EMIT_MS;

/** Grobe Prüfung vor dem Upload; der Server prüft den Inhalt (Client-MIME ist nur ein Hinweis). */
export const ACCEPT: Record<MediaType, string> = {
  image: "image/*",
  reel: "video/*",
  video: "video/*",
  podcast: "audio/*",
};
export const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
/** Typ einer Datei nach Format: Foto = Bild, Video hochkant = Reel, sonst Video (der Server prüft beim Verarbeiten erneut). */
export const mediaTypeFor = (
  file: { name: string; type: string },
  size: { width: number; height: number } | null,
): MediaType =>
  file.type.startsWith("video/") || (!file.type && VIDEO_EXT.test(file.name))
    ? size && size.height > size.width
      ? "reel"
      : "video"
    : "image";

export function validateFile(
  file: { size: number; type: string },
  type: MediaType,
  maxBytes: number,
): UploadError | null {
  if (file.size === 0) return "empty";
  if (file.size > maxBytes) return "tooLarge";
  if (file.type && !file.type.startsWith(ACCEPT[type].replace("*", ""))) return "type";
  return null;
}

/** tus versucht bei Netzfehlern und Serverfehlern erneut, nie bei Ablehnung durch Sitzung oder Prüfung. */
export const shouldRetry = (status: number | undefined) =>
  status === undefined || status >= 500 || [408, 409, 423, 429].includes(status);

export function classifyError(status: number | undefined): UploadError {
  if (status === 401 || status === 403) return "session";
  if (status === 413) return "tooLarge";
  if (status === 400) return "type";
  return "failed";
}

/** Größen- und Typfehler entstehen vor dem Upload; erneut versuchen hilft nur bei Netz-/Serverproblemen. */
export const canRetryUpload = (e: UploadError) => e === "failed" || e === "session";
