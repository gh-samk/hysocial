import { and, eq, lte, sql } from "drizzle-orm";
import { job, media, type Db } from "@hysocial/db";

export type Job = typeof job.$inferSelect;

export const MAX_ATTEMPTS = 3;
export const LOCK_TIMEOUT_MS = 10 * 60_000;
const BACKOFF_MS = 30_000;

/** Hängende Jobs (Worker abgestürzt) freigeben; erschöpfte Versuche enden als failed. */
export function releaseStale(db: Db, now: Date): void {
  const stale = db
    .select()
    .from(job)
    .where(
      and(eq(job.status, "running"), lte(job.lockedAt, new Date(now.getTime() - LOCK_TIMEOUT_MS))),
    )
    .all();
  for (const j of stale) {
    if (j.attempts >= MAX_ATTEMPTS) retryOrFail(db, j, "timeout", true, now);
    else
      db.update(job)
        .set({ status: "queued", lockedAt: null, error: "timeout" })
        .where(and(eq(job.id, j.id), eq(job.status, "running")))
        .run();
  }
}

/** Übernimmt den ältesten fälligen Job; ein einziges UPDATE, daher gewinnt bei Gleichzeitigkeit genau einer. */
export function claimNext(db: Db, now: Date): Job | null {
  releaseStale(db, now);
  const next = sql`(select id from job where status = 'queued' and run_after <= ${now.getTime()} order by run_after, created_at limit 1)`;
  return (
    db
      .update(job)
      .set({ status: "running", lockedAt: now, attempts: sql`${job.attempts} + 1` })
      .where(and(eq(job.status, "queued"), eq(job.id, next)))
      .returning()
      .get() ?? null
  );
}

/** Hält die Sperre eines laufenden Jobs frisch, damit lange Encodes nicht als hängend gelten. */
export function touch(db: Db, id: string, now: Date): void {
  db.update(job)
    .set({ lockedAt: now })
    .where(and(eq(job.id, id), eq(job.status, "running")))
    .run();
}

/** Beenden per SIGTERM: Job wieder freigeben, ohne den Versuch zu verbrauchen. */
export function release(db: Db, id: string): void {
  db.update(job)
    .set({ status: "queued", lockedAt: null, attempts: sql`${job.attempts} - 1` })
    .where(and(eq(job.id, id), eq(job.status, "running")))
    .run();
}

/** Fehlerpfad: später erneut versuchen oder endgültig scheitern (job + media = failed, mit Code). */
export function retryOrFail(
  db: Db,
  j: Job,
  code: string,
  permanent: boolean,
  now: Date,
): "retry" | "failed" {
  const final = permanent || j.attempts >= MAX_ATTEMPTS;
  db.transaction((tx) => {
    const r = tx
      .update(job)
      .set(
        final
          ? { status: "failed", lockedAt: null, error: code }
          : {
              status: "queued",
              lockedAt: null,
              error: code,
              runAfter: new Date(now.getTime() + BACKOFF_MS * 2 ** (j.attempts - 1)),
            },
      )
      .where(and(eq(job.id, j.id), eq(job.status, "running")))
      .run();
    if (final && r.changes)
      tx.update(media)
        .set({ status: "failed", error: code, updatedAt: now })
        .where(and(eq(media.id, j.mediaId), eq(media.status, "processing")))
        .run();
  });
  return final ? "failed" : "retry";
}
