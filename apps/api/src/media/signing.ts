import { createHmac } from "node:crypto";
import { safeEqual } from "../safe-equal.ts";

type Key = { SESSION_SECRET: string };

export const FILE_URL_TTL_SEC = 2 * 3600;

// Präfix "file:" trennt den Zweck von CSRF-Token und späteren Passwort-Cookies, die denselben Schlüssel nutzen.
const mac = (env: Key, publicId: string, variant: string, exp: number) =>
  createHmac("sha256", env.SESSION_SECRET)
    .update(`file:${publicId}:${variant}:${exp}`)
    .digest("base64url");

/** Query-Parameter für eine Datei-URL, gebunden an Medium und Variante, gültig bis exp (Unix-Sekunden). */
export function signFile(
  env: Key,
  publicId: string,
  variant: string,
  nowMs: number,
  ttlSec = FILE_URL_TTL_SEC,
) {
  const exp = Math.floor(nowMs / 1000) + ttlSec;
  return { exp: String(exp), sig: mac(env, publicId, variant, exp) };
}

export function verifyFile(
  env: Key,
  publicId: string,
  variant: string,
  q: { exp?: string; sig?: string },
  nowMs: number,
): boolean {
  if (!q.exp || !q.sig || !/^\d{1,12}$/.test(q.exp)) return false;
  const exp = Number(q.exp);
  // Signatur immer prüfen, Ablauf danach: gleiche Laufzeit für abgelaufen/manipuliert.
  const ok = safeEqual(mac(env, publicId, variant, exp), q.sig);
  return ok && exp * 1000 > nowMs;
}
