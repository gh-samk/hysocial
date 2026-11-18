import { randomBytes } from "node:crypto";
import type { media } from "@hysocial/db";

type Media = typeof media.$inferSelect;
export type MediaType = Media["type"];
export type MediaStatus = Media["status"];

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
export const PUBLIC_ID = /^[a-z2-7]{16}$/;

/** 16 Zeichen Base32 = 80 Bit Zufall; bei "nur per Link" ist die ID das Geheimnis. */
export function publicId(): string {
  const bytes = randomBytes(16); // 5 Bit pro Zeichen; Byte & 31 ist gleichverteilt (32 teilt 256)
  return Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
}

export type Viewer = { ownerId: string } | null;

/**
 * Darf diese Person Dateien/Seite des Mediums sehen? `signed` = gültige Signatur (Datei) bzw. gültiges
 * Passwort-Cookie (Seite) für genau dieses Medium. Besitzer sehen alles; alle anderen nur fertige Medien.
 */
export function canView(
  m: Pick<Media, "ownerId" | "visibility" | "status">,
  viewer: Viewer,
  signed: boolean,
): boolean {
  if (viewer && viewer.ownerId === m.ownerId) return true;
  if (m.status !== "ready") return false;
  switch (m.visibility) {
    case "public":
    case "unlisted":
      return true;
    case "password":
      return signed;
    default:
      return false; // private; Signaturen helfen hier nie
  }
}

const NEXT: Record<MediaStatus, MediaStatus[]> = {
  uploading: ["processing", "failed"],
  processing: ["ready", "failed"],
  ready: [],
  failed: ["processing"], // Wiederholen
};

export const canTransition = (from: MediaStatus, to: MediaStatus) => NEXT[from].includes(to);

export function assertTransition(from: MediaStatus, to: MediaStatus): void {
  if (!canTransition(from, to)) throw new Error(`invalid_transition:${from}->${to}`);
}

export type ProbeKind = "image" | "video" | "audio";

/** Der Typ kommt vom Upload (Nutzer wählt), der Inhalt aus ffprobe/sharp; beides muss zusammenpassen. */
export const typeMatchesProbe = (type: MediaType, kind: ProbeKind | null): boolean =>
  kind !== null &&
  ({ image: "image", reel: "video", video: "video", podcast: "audio" } as const)[type] === kind;
