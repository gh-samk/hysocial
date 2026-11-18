import { stat, rm } from "node:fs/promises";
import { join } from "node:path";
import { and, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { job, media, type Db } from "@hysocial/db";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Vollständige Datei ohne Abschluss: erst nach dieser Frist übernehmen, damit ein laufendes onUploadFinish nicht kollidiert. */
export const FINISH_GRACE_MS = 5 * 60_000;
export const DISCARD_AFTER_MS = 24 * 3_600_000;

/** Datei des tus-Servers samt `<id>.json`; die ID kommt aus der DB, wird aber trotzdem geprüft. */
export async function removeUpload(dir: string, id: string): Promise<void> {
  if (!UUID.test(id)) throw new Error("invalid_media_id");
  await Promise.all([
    rm(join(dir, id), { force: true }),
    rm(join(dir, `${id}.json`), { force: true }),
  ]);
}

export type UploadState = {
  sizeBytes: number | null;
  createdAt: Date;
  file: { size: number; mtime: Date } | null;
};

/** finish = Datei vollständig, Abschluss ging verloren; discard = verwaist/abgebrochen; sonst keep. */
export function classifyUpload(u: UploadState, now: Date): "finish" | "discard" | "keep" {
  // Letzte Aktivität statt nur Anlegezeit: ein langsamer, aber aktiver Upload wird nicht verworfen.
  const idle = now.getTime() - Math.max(u.createdAt.getTime(), u.file?.mtime.getTime() ?? 0);
  if (u.file && u.sizeBytes !== null && u.file.size >= u.sizeBytes)
    return idle >= FINISH_GRACE_MS ? "finish" : "keep";
  return idle >= DISCARD_AFTER_MS ? "discard" : "keep";
}

export async function cleanupUploads(
  db: Db,
  dir: string,
  now: Date,
): Promise<{ finished: number; discarded: number }> {
  const result = { finished: 0, discarded: 0 };
  for (const m of db.select().from(media).where(eq(media.status, "uploading")).all()) {
    if (!UUID.test(m.id)) continue;
    const s = await stat(join(dir, m.id)).catch(() => null);
    const action = classifyUpload(
      {
        sizeBytes: m.sizeBytes,
        createdAt: m.createdAt,
        file: s?.isFile() ? { size: s.size, mtime: s.mtime } : null,
      },
      now,
    );
    if (action === "keep") continue;
    const won = db.transaction((tx) => {
      const where = and(eq(media.id, m.id), eq(media.status, "uploading"));
      if (action === "discard") return tx.delete(media).where(where).run().changes > 0;
      const r = tx.update(media).set({ status: "processing", updatedAt: now }).where(where).run();
      if (r.changes)
        tx.insert(job)
          .values({
            id: randomUUID(),
            ownerId: m.ownerId,
            mediaId: m.id,
            kind: "process",
            runAfter: now,
            createdAt: now,
          })
          .run();
      return r.changes > 0;
    });
    if (!won) continue; // der Upload wurde inzwischen abgeschlossen
    if (action === "discard") {
      await removeUpload(dir, m.id);
      result.discarded++;
    } else result.finished++;
  }
  return result;
}
