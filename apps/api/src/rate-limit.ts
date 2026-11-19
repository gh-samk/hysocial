import { createHmac } from "node:crypto";
import { eq, inArray, lte, sql } from "drizzle-orm";
import { RATE_LIMIT_MAX_WINDOW_MS, rateLimit, type Db } from "@hysocial/db";

export const WINDOW_MS = 15 * 60_000;

// shortcut: Prozess-global (ein Secret je Prozess; createApp setzt es), bei mehreren Secrets im Prozess je Instanz kapseln.
let hmacKey: Buffer | undefined;
export const initRateLimit = (secret: string) => {
  hmacKey = createHmac("sha256", secret).update("hysocial:rate-limit:v1").digest();
};
/** Gespeicherter Schlüssel: IP und E-Mail stehen nie im Klartext in der DB (HMAC-SHA256, 32 Hex-Zeichen). */
export function rateKey(key: string) {
  if (!hmacKey) throw new Error("initRateLimit fehlt");
  return createHmac("sha256", hmacKey).update(key).digest("hex").slice(0, 32);
}

/** Sekunden bis zum Ablauf der längsten gesperrten Sperre, 0 wenn keine Grenze erreicht ist. */
export function blockedFor(
  db: Pick<Db, "select">,
  rawKeys: [key: string, max: number][],
  now = Date.now(),
  windowMs = WINDOW_MS,
): number {
  const keys = rawKeys.map(([k, max]): [string, number] => [rateKey(k), max]);
  const rows = db
    .select()
    .from(rateLimit)
    .where(
      inArray(
        rateLimit.key,
        keys.map(([k]) => k),
      ),
    )
    .all();
  let wait = 0;
  for (const [key, max] of keys) {
    const row = rows.find((r) => r.key === key);
    if (!row || row.windowStart.getTime() + windowMs <= now || row.count < max) continue;
    wait = Math.max(wait, Math.ceil((row.windowStart.getTime() + windowMs - now) / 1000));
  }
  return wait;
}

/** Zählt einen Fehlversuch je Schlüssel; ein abgelaufenes Fenster beginnt neu. */
export function recordFailure(
  db: Pick<Db, "delete" | "insert">,
  rawKeys: string[],
  now = Date.now(),
  windowMs = WINDOW_MS,
) {
  const keys = rawKeys.map(rateKey);
  // Aufräumen nie nach dem eigenen (kürzeren) Fenster: sonst verschwinden die längeren Sperren anderer Schlüssel
  // (z. B. das 1-Stunden-Export-Ticket). Grenze ist das längste Fenster überhaupt.
  db.delete(rateLimit)
    .where(lte(rateLimit.windowStart, new Date(now - RATE_LIMIT_MAX_WINDOW_MS)))
    .run();
  for (const key of keys) {
    db.insert(rateLimit)
      .values({ key, count: 1, windowStart: new Date(now) })
      .onConflictDoUpdate({
        target: rateLimit.key,
        set: {
          count: sql`case when ${rateLimit.windowStart} + ${windowMs} <= ${now} then 1 else ${rateLimit.count} + 1 end`,
          windowStart: sql`case when ${rateLimit.windowStart} + ${windowMs} <= ${now} then ${now} else ${rateLimit.windowStart} end`,
        },
      })
      .run();
  }
}

export function clearFailures(db: Db, key: string) {
  db.delete(rateLimit)
    .where(eq(rateLimit.key, rateKey(key)))
    .run();
}

/**
 * Prüft die Grenzen und zählt den Versuch im selben synchronen Schritt (Transaktion, kein await dazwischen):
 * parallele Anfragen können die Grenze so nicht überrennen. Liefert Wartesekunden, 0 = Versuch gezählt.
 */
export function reserveAttempt(
  db: Db,
  keys: [key: string, max: number][],
  now = Date.now(),
  windowMs = WINDOW_MS,
) {
  return db.transaction((tx) => {
    const wait = blockedFor(tx, keys, now, windowMs);
    if (!wait)
      recordFailure(
        tx,
        keys.map(([k]) => k),
        now,
        windowMs,
      );
    return wait;
  });
}
