import { eq, isNull, and } from "drizzle-orm";
import { setupState, type Db } from "@hysocial/db";
import { safeEqual } from "./safe-equal.ts";

export type SetupTokenResult = "ok" | "invalid" | "gone";

export function needsSetup(db: Pick<Db, "select">): boolean {
  const row = db.select().from(setupState).where(eq(setupState.id, 1)).get();
  return !row?.completedAt;
}

/**
 * Prüft das Setup-Token und verbraucht es bei Erfolg: "ok" genau einmal, danach "gone" (HTTP 410).
 * Das Token wird nie geloggt. Synchron, daher in einem Prozess ohne Race.
 * Wird in der Setup-Transaktion vor der Besitzer-Anlage aufgerufen; schlägt sie fehl, bleibt nichts zurück.
 */
export function consumeSetupToken(
  db: Pick<Db, "select" | "update">,
  expected: string,
  provided: string,
): SetupTokenResult {
  if (!needsSetup(db)) return "gone";
  if (!safeEqual(expected, provided)) return "invalid";
  const done = db
    .update(setupState)
    .set({ completedAt: new Date() })
    .where(and(eq(setupState.id, 1), isNull(setupState.completedAt)))
    .run();
  return done.changes === 1 ? "ok" : "gone";
}
