import { Upload } from "tus-js-client";
import type { MediaType } from "./media.ts";
import { classifyError, shouldEmit, shouldRetry, type UploadError } from "./uploadState.ts";

export type UploadHandle = {
  pause: () => Promise<void>;
  resume: () => void;
  /** Bricht ab und löscht den Teil-Upload auf dem Server. */
  cancel: () => Promise<void>;
};
export type UploadCallbacks = {
  onProgress: (sent: number, total: number) => void;
  onRetry: () => void;
  onSuccess: (mediaId: string) => void;
  onError: (error: UploadError) => void;
};

/** Anzeigemaße eines Videos aus den Metadaten (Browser wendet die Drehung an); null bei Fehler oder nach 5 s. */
export function probeVideoSize(file: File): Promise<{ width: number; height: number } | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    const done = (r: { width: number; height: number } | null) => {
      clearTimeout(timer);
      v.removeAttribute("src");
      URL.revokeObjectURL(url);
      resolve(r);
    };
    const timer = setTimeout(() => done(null), 5000);
    v.preload = "metadata";
    v.onloadedmetadata = () => done({ width: v.videoWidth, height: v.videoHeight });
    v.onerror = () => done(null);
    v.src = url;
  });
}

const ENDPOINT = "/api/uploads";
const CHUNK_BYTES = 8 * 1024 * 1024; // kleine Stücke: Pause und Fortsetzen verlieren wenig
const RETRY_DELAYS = [0, 1000, 3000, 5000, 10000];
const TUS_PREFIX = "tus::"; // Schlüssel von tus-js-client im localStorage (urlStorage)

/** tus-Upload mit CSRF-Header; setzt über den gespeicherten Fingerabdruck einen früheren Versuch fort. */
export function startUpload(
  file: File,
  type: MediaType,
  csrf: string,
  cb: UploadCallbacks,
): UploadHandle {
  let lastAt = 0;
  const upload = new Upload(file, {
    endpoint: `${location.origin}${ENDPOINT}`,
    headers: { "X-CSRF-Token": csrf },
    metadata: { type, filename: file.name },
    chunkSize: CHUNK_BYTES,
    retryDelays: RETRY_DELAYS,
    removeFingerprintOnSuccess: true,
    onShouldRetry: (err) => {
      const retry = shouldRetry(err.originalResponse?.getStatus());
      if (retry) cb.onRetry();
      return retry;
    },
    onProgress: (sent, total) => {
      const now = Date.now();
      if (!shouldEmit(lastAt, now, sent, total)) return;
      lastAt = now;
      cb.onProgress(sent, total);
    },
    onSuccess: () => cb.onSuccess(upload.url?.split("/").pop() ?? ""),
    onError: (err) =>
      cb.onError(
        classifyError(
          (err as { originalResponse?: { getStatus(): number } }).originalResponse?.getStatus(),
        ),
      ),
  });
  void upload.findPreviousUploads().then((prev) => {
    if (prev[0]) upload.resumeFromPreviousUpload(prev[0]);
    upload.start();
  });
  return {
    pause: () => upload.abort(),
    resume: () => upload.start(),
    cancel: () => upload.abort(true),
  };
}

/** Dateinamen unterbrochener Uploads aus dem localStorage (nur Name und Größe, keine Inhalte). */
export function findStoredUploads(): string[] {
  const names: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(TUS_PREFIX)) continue;
      const entry = JSON.parse(localStorage.getItem(key) ?? "{}") as {
        metadata?: { filename?: unknown };
      };
      if (typeof entry.metadata?.filename === "string") names.push(entry.metadata.filename);
    }
  } catch {
    // localStorage gesperrt oder Eintrag beschädigt: dann eben kein Hinweis
  }
  return names;
}
