/** Antwort von GET /api/overview (apps/api/src/overview.ts): Zahlen der Übersicht, keine Aufrufe oder Wiedergaben. */
export type Overview = {
  published: number;
  publishedWeek: number;
  processing: number;
  failed: number;
  storage: { videos: number; images: number; audio: number };
  worker: "ok" | "stalled";
};

/** Eintrag von GET /api/backups. */
export type BackupRow = {
  id: string;
  location: "server" | "s3";
  createdAt: string;
  sizeBytes: number;
};

/** Anteile (0 bis 1) von Videos, Bildern und Audio am belegten Speicher für die gestapelte Leiste. */
export function storageShares(s: Overview["storage"]): Overview["storage"] {
  const total = s.videos + s.images + s.audio;
  if (total <= 0) return { videos: 0, images: 0, audio: 0 };
  return { videos: s.videos / total, images: s.images / total, audio: s.audio / total };
}
