import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { aiToken, instanceProfile, type Db } from "@hysocial/db";
import { safeEqual } from "../safe-equal.ts";

export type AiToken = typeof aiToken.$inferSelect;
export type Scope = AiToken["scope"];

export const TOKEN_PREFIX = "hsmcp_";
export const LEVEL: Record<Scope, number> = { read: 0, draft: 1, publish: 2 };

const hashOf = (plain: string) => createHash("sha256").update(plain).digest("hex");

/** 256 Bit Zufall; gespeichert werden nur der SHA-256 und die letzten 4 Zeichen, der Klartext nie. */
export function newToken() {
  const plain = TOKEN_PREFIX + randomBytes(32).toString("base64url");
  return { plain, hash: hashOf(plain), last4: plain.slice(-4) };
}

export const aiEnabled = (db: Db) =>
  db.select({ on: instanceProfile.aiEnabled }).from(instanceProfile).get()?.on ?? false;

export const tokenStatus = (t: AiToken, now = Date.now()) =>
  t.revokedAt ? "revoked" : t.expiresAt && t.expiresAt.getTime() <= now ? "expired" : "active";

/** Gültiger Schlüssel zum Klartext oder null (unbekannt, widerrufen, abgelaufen sehen von außen gleich aus). */
export function findToken(db: Db, plain: string): AiToken | null {
  if (!plain.startsWith(TOKEN_PREFIX) || plain.length > 100) return null;
  const hash = hashOf(plain);
  const row = db.select().from(aiToken).where(eq(aiToken.tokenHash, hash)).get();
  return row && safeEqual(row.tokenHash, hash) && tokenStatus(row) === "active" ? row : null;
}
