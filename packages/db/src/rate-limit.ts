import { lte } from "drizzle-orm";
import type { Db } from "./index.ts";
import { passwordReset, rateLimit } from "./schema.ts";

/** Längstes Zählfenster (Export-Ticket, 1 h): älter ist jede Zeile abgelaufen. */
export const RATE_LIMIT_MAX_WINDOW_MS = 3600_000;

/** Löscht abgelaufene Zähler; liefert die Zahl gelöschter Zeilen. */
export const purgeRateLimit = (db: Pick<Db, "delete">, now = Date.now()) =>
  db
    .delete(rateLimit)
    .where(lte(rateLimit.windowStart, new Date(now - RATE_LIMIT_MAX_WINDOW_MS)))
    .run().changes;

/** Löscht Reset-Tokens, die seit mehr als einem Tag abgelaufen sind (genutzte und ungenutzte). */
export const purgePasswordResets = (db: Pick<Db, "delete">, now = Date.now()) =>
  db
    .delete(passwordReset)
    .where(lte(passwordReset.expiresAt, new Date(now - 24 * 3600_000)))
    .run().changes;
