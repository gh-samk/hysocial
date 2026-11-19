import { createHash, createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, lte } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Env } from "@hysocial/config";
import { session, type Db } from "@hysocial/db";
import { safeEqual } from "./safe-equal.ts";

export type SessionEnv = Pick<Env, "SESSION_SECRET" | "COOKIE_SECURE">;

const SESSION_MS = 14 * 24 * 3600_000;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
// __Host- erzwingt Secure, Path=/ und kein Domain-Attribut; ohne Secure (lokale Entwicklung) nicht erlaubt.
const cookieName = (env: SessionEnv) => (env.COOKIE_SECURE ? "__Host-session" : "session");

/** CSRF-Token: aus der Session-ID abgeleitet, wechselt mit jeder neuen Session. */
export const csrfFor = (env: SessionEnv, sessionId: string) =>
  createHmac("sha256", env.SESSION_SECRET).update(`csrf:${sessionId}`).digest("base64url");

/** Rotation: eine mitgeschickte alte Session wird gelöscht, immer entsteht ein neues Token. */
export function startSession(
  c: Context,
  db: Db,
  env: SessionEnv,
  ownerId: string,
  method: (typeof session.$inferInsert)["method"] = "password",
): string {
  const old = getCookie(c, cookieName(env));
  if (old)
    db.delete(session)
      .where(eq(session.id, sha256(old)))
      .run();
  const now = Date.now();
  db.delete(session)
    .where(lte(session.expiresAt, new Date(now)))
    .run();
  const token = randomBytes(32).toString("base64url");
  db.insert(session)
    .values({
      id: sha256(token),
      ownerId,
      createdAt: new Date(now),
      expiresAt: new Date(now + SESSION_MS),
      method,
    })
    .run();
  setCookie(c, cookieName(env), token, {
    httpOnly: true,
    sameSite: "Strict",
    secure: env.COOKIE_SECURE,
    path: "/",
    maxAge: SESSION_MS / 1000,
  });
  return csrfFor(env, sha256(token));
}

export function currentSession(c: Context, db: Db, env: SessionEnv) {
  const token = getCookie(c, cookieName(env));
  if (!token) return null;
  const id = sha256(token);
  const row = db
    .select()
    .from(session)
    .where(and(eq(session.id, id), gt(session.expiresAt, new Date())))
    .get();
  return row ?? null;
}

export function endSession(c: Context, db: Db, env: SessionEnv) {
  const token = getCookie(c, cookieName(env));
  if (!token) return;
  db.delete(session)
    .where(eq(session.id, sha256(token)))
    .run();
  deleteCookie(c, cookieName(env), { path: "/", secure: env.COOKIE_SECURE });
}

export const csrfValid = (c: Context, env: SessionEnv, sessionId: string) =>
  safeEqual(csrfFor(env, sessionId), c.req.header("x-csrf-token") ?? "");
