import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { job, media, owner, openDb, type Db } from "@hysocial/db";

export const tmp = (prefix = "hy-worker-") => mkdtempSync(join(tmpdir(), prefix));
export const T0 = new Date("2026-01-01T12:00:00Z");

export function seedOwner(db: Db): string {
  const id = randomUUID();
  db.insert(owner)
    .values({ id, name: "O", email: `${id}@example.com`, createdAt: T0 })
    .run();
  return id;
}

/** Medium samt optionalem Job; Status des Mediums frei wählbar. */
export function seedMedia(
  db: Db,
  o: Partial<typeof media.$inferInsert> & { job?: Partial<typeof job.$inferInsert> | false } = {},
) {
  const { job: jobOpts, ...m } = o;
  const ownerId = m.ownerId ?? seedOwner(db);
  const id = m.id ?? randomUUID();
  db.insert(media)
    .values({
      id,
      ownerId,
      publicId: id.replaceAll("-", "").slice(0, 16),
      type: "video",
      status: "processing",
      createdAt: T0,
      updatedAt: T0,
      ...m,
    })
    .run();
  const jobId = randomUUID();
  if (jobOpts !== false)
    db.insert(job)
      .values({
        id: jobId,
        ownerId,
        mediaId: id,
        kind: "process",
        runAfter: T0,
        createdAt: T0,
        ...jobOpts,
      })
      .run();
  return { id, ownerId, jobId };
}

export const memoryDb = () => openDb(":memory:");
