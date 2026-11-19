import { createHmac } from "node:crypto";
import { safeEqual } from "../safe-equal.ts";

type Key = { SESSION_SECRET: string };

export const FILE_URL_TTL_SEC = 2 * 3600;

// Präfix "file:" trennt den Zweck von CSRF-Token und späteren Passwort-Cookies, die denselben Schlüssel nutzen.
// Der Passwort-Hash eines password-Mediums fließt ein: nach einem Passwortwechsel sind alte Links ungültig.
const mac = (env: Key, publicId: string, variant: string, exp: number, passwordHash: string) =>
  createHmac("sha256", env.SESSION_SECRET)
    .update(`file:${publicId}:${variant}:${exp}:${passwordHash}`)
    .digest("base64url");

/** Query-Parameter für eine Datei-URL, gebunden an Medium und Variante, gültig bis exp (Unix-Sekunden). */
export function signFile(
  env: Key,
  publicId: string,
  variant: string,
  nowMs: number,
  ttlSec = FILE_URL_TTL_SEC,
  passwordHash = "",
) {
  const exp = Math.floor(nowMs / 1000) + ttlSec;
  return { exp: String(exp), sig: mac(env, publicId, variant, exp, passwordHash) };
}

export function verifyFile(
  env: Key,
  publicId: string,
  variant: string,
  q: { exp?: string; sig?: string },
  nowMs: number,
  passwordHash = "",
): boolean {
  if (!q.exp || !q.sig || !/^\d{1,12}$/.test(q.exp)) return false;
  const exp = Number(q.exp);
  // Signatur immer prüfen, Ablauf danach: gleiche Laufzeit für abgelaufen/manipuliert.
  const ok = safeEqual(mac(env, publicId, variant, exp, passwordHash), q.sig);
  return ok && exp * 1000 > nowMs;
}

export const UNLOCK_TTL_SEC = 12 * 3600;

/** __Host- nur mit Secure (siehe Session-Cookie). */
export const unlockCookieName = (env: { COOKIE_SECURE: boolean }, publicId: string) =>
  `${env.COOKIE_SECURE ? "__Host-" : ""}unlock-${publicId}`;

// Der Passwort-Hash fließt in die Signatur: ein neues Passwort macht alle alten Cookies ungültig.
const unlockMac = (env: Key, publicId: string, passwordHash: string, exp: number) =>
  createHmac("sha256", env.SESSION_SECRET)
    .update(`unlock:${publicId}:${passwordHash}:${exp}`)
    .digest("base64url");

/** Cookie-Wert "<exp>.<mac>", gebunden an Medium und aktuelles Passwort. */
export function signUnlock(env: Key, publicId: string, passwordHash: string, nowMs: number) {
  const exp = Math.floor(nowMs / 1000) + UNLOCK_TTL_SEC;
  return `${exp}.${unlockMac(env, publicId, passwordHash, exp)}`;
}

export function verifyUnlock(
  env: Key,
  publicId: string,
  passwordHash: string | null,
  value: string | undefined,
  nowMs: number,
): boolean {
  const m = /^(\d{1,12})\.([\w-]{43})$/.exec(value ?? "");
  if (!m || !passwordHash) return false;
  const exp = Number(m[1]);
  const ok = safeEqual(unlockMac(env, publicId, passwordHash, exp), m[2]!);
  return ok && exp * 1000 > nowMs;
}
