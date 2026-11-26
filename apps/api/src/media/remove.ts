import { rm } from "node:fs/promises";
import { join } from "node:path";
import { eq } from "drizzle-orm";
import type { Env } from "@hysocial/config";
import { collectionItem, media, mediaFile, reindexMedia, type Db } from "@hysocial/db";
import type { Storage } from "@hysocial/storage";
import { compactPositions } from "../collections.ts";
import { uploadDir } from "../uploads.ts";

/** Löscht ein Medium samt Dateien (Verwaltung und KI-Zugang teilen sich diesen einen Weg). */
export async function removeMedia(
  env: Pick<Env, "DATA_DIR">,
  db: Db,
  storage: Storage,
  m: typeof media.$inferSelect,
) {
  // Erst Dateien, dann Zeilen: schlägt das Löschen fehl, bleiben die Zeilen und der Aufruf lässt sich wiederholen.
  const removed = new Set<string>();
  for (const f of db.select().from(mediaFile).where(eq(mediaFile.mediaId, m.id)).all()) {
    await storage.delete(f.storageKey);
    removed.add(f.storageKey);
  }
  const tmp = join(uploadDir(env), m.id); // m.id ist eine geprüfte UUID, kein Nutzerpfad
  await rm(tmp, { force: true });
  await rm(`${tmp}.json`, { force: true });
  const late = db.transaction((tx) => {
    // Der Worker kann zwischen Lesen und Löschen eine Variante ergänzt haben: nochmals lesen, sonst blieben Waisen im Storage.
    const added = tx
      .select({ key: mediaFile.storageKey })
      .from(mediaFile)
      .where(eq(mediaFile.mediaId, m.id))
      .all()
      .map((f) => f.key)
      .filter((k) => !removed.has(k));
    const cols = tx
      .select({ id: collectionItem.collectionId })
      .from(collectionItem)
      .where(eq(collectionItem.mediaId, m.id))
      .all();
    tx.delete(media).where(eq(media.id, m.id)).run(); // media_file, job, media_tag, collection_item per Cascade
    for (const { id } of cols) compactPositions(tx, id);
    reindexMedia(tx, m.id);
    return added;
  });
  for (const key of late) await storage.delete(key);
}
