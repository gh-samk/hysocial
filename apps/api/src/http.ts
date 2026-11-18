import type { Context } from "hono";
import type { ZodType } from "zod";
import { z } from "zod";
import { blockedFor, reserveAttempt } from "./rate-limit.ts";
import type { Db } from "@hysocial/db";

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
export const newPassword = z.string().min(12).max(256);
export const displayName = z.string().trim().min(1).max(80);
export const challengeResponse = z.object({
  challengeId: z.string().max(100),
  response: z.looseObject({}),
});

/** Body als JSON gegen das Schema prüfen; null bei Fehler (Aufrufer antwortet 400). */
export async function parse<T>(c: Context, schema: ZodType<T>): Promise<T | null> {
  const r = schema.safeParse(await c.req.json().catch(() => null));
  return r.success ? r.data : null;
}

export const bad = (c: Context) => c.json({ error: "invalid" }, 400);

export const limited = (c: Context, waitSec: number) =>
  c.json({ error: "rate_limited", minutes: Math.ceil(waitSec / 60) }, 429, {
    "Retry-After": String(waitSec),
  });

/** Parallelitätsdeckel erreicht: kein Fehlversuch, nur kurz warten (die UI zeigt keine Minuten und sperrt nicht). */
export const busy = (c: Context) => c.json({ error: "busy" }, 429, { "Retry-After": "1" });

/** 429-Antwort, wenn eine der Grenzen erreicht ist, sonst undefined. */
export function guard(c: Context, db: Db, keys: [string, number][]) {
  const wait = blockedFor(db, keys);
  return wait ? limited(c, wait) : undefined;
}

/** Wie guard, zählt den Versuch aber sofort mit (vor jedem await), ohne Freigabe. */
export function claim(c: Context, db: Db, keys: [string, number][], windowMs?: number) {
  const wait = reserveAttempt(db, keys, Date.now(), windowMs);
  return wait ? limited(c, wait) : undefined;
}
