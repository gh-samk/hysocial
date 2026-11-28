import { createReadStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, notInArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { job, media, mediaFile, reindexMedia, type Db } from "@hysocial/db";
import { storageKey, type Storage } from "@hysocial/storage";
import { assertTransition } from "../../api/src/media/domain.ts";
import { cleanupUploads, removeUpload } from "./cleanup.ts";
import { JobError } from "./errors.ts";
import type { OutFile, Processor } from "./process/types.ts";
import { claimNext, LOCK_TIMEOUT_MS, release, retryOrFail, touch, type Job } from "./queue.ts";

export type Deps = {
  db: Db;
  storage: Storage;
  /** `${DATA_DIR}/tmp/uploads`: Dateien des tus-Servers. */
  uploadDir: string;
  /** Arbeitsverzeichnisse der Jobs (lokale Platte, nie der Storage-Mount). */
  workDir: string;
  process: Processor;
};

const log = (msg: string) => console.log(`[worker] ${msg}`);

/** Verarbeitet höchstens einen Job; true, wenn einer lief. */
export async function runOne(
  d: Deps,
  signal: AbortSignal,
  now: () => Date = () => new Date(),
): Promise<boolean> {
  const j = claimNext(d.db, now());
  if (!j) return false;
  const lock = setInterval(() => touch(d.db, j.id, now()), LOCK_TIMEOUT_MS / 5);
  try {
    await execute(d, j, signal, now);
    log(`job ${j.id} fertig`);
  } catch (e) {
    if (signal.aborted) release(d.db, j.id);
    else {
      const permanent = e instanceof JobError && e.permanent;
      const code = e instanceof JobError ? e.code : "internal";
      log(
        `job ${j.id} Fehler ${code}${e instanceof JobError ? "" : `: ${e instanceof Error ? e.name : "unbekannt"}`}`,
      );
      retryOrFail(d.db, j, code, permanent, now());
      // Nur abgelehnte Dateien werden gelöscht; nach erschöpften Versuchen bleibt das Original für "Wiederholen".
      if (permanent) await removeUpload(d.uploadDir, j.mediaId);
    }
  } finally {
    clearInterval(lock);
  }
  return true;
}

async function execute(d: Deps, j: Job, signal: AbortSignal, now: () => Date): Promise<void> {
  const m = d.db.select().from(media).where(eq(media.id, j.mediaId)).get();
  if (!m || m.status !== "processing") {
    d.db.update(job).set({ status: "done", lockedAt: null }).where(eq(job.id, j.id)).run();
    return;
  }
  const input = join(d.uploadDir, m.id);
  if (!(await stat(input).catch(() => null))?.isFile()) throw new JobError("source_missing", true);

  await mkdir(d.workDir, { recursive: true });
  const work = await mkdtemp(join(d.workDir, "job-"));
  const keys: string[] = [];
  try {
    const out = await d.process(m, input, work, signal);
    // Eigenes Titelbild: poster und thumb bleiben unangetastet (Dateien und Zeilen), auch bei Retry und Neuverarbeitung.
    const custom = m.posterSource === "custom";
    const keepPoster = (f: OutFile) =>
      !(custom && (f.variant === "poster" || f.variant === "thumb"));
    const files: OutFile[] = [
      {
        variant: "original",
        path: input,
        ...out.original,
        width: out.width ?? undefined,
        height: out.height ?? undefined,
      },
      ...out.files.filter(keepPoster),
    ];
    const rows: (typeof mediaFile.$inferInsert)[] = [];
    for (const f of files) {
      const key = storageKey(m.id, f.variant, f.ext);
      const { size } = await stat(f.path);
      await d.storage.delete(key); // Wiederholung nach halbem Lauf: put überschreibt nie
      await d.storage.put(key, createReadStream(f.path), size);
      keys.push(key);
      rows.push({
        id: randomUUID(),
        ownerId: m.ownerId,
        mediaId: m.id,
        variant: f.variant,
        storageKey: key,
        mime: f.mime,
        sizeBytes: size,
        width: f.width ?? null,
        height: f.height ?? null,
      });
    }
    const done = d.db.transaction((tx) => {
      const cur = tx
        .select({ status: media.status, publishedAt: media.publishedAt })
        .from(media)
        .where(eq(media.id, m.id))
        .get();
      if (!cur) return false; // während der Verarbeitung gelöscht
      assertTransition(cur.status, "ready");
      tx.delete(mediaFile)
        .where(
          and(
            eq(mediaFile.mediaId, m.id),
            custom ? notInArray(mediaFile.variant, ["poster", "thumb"]) : undefined,
          ),
        )
        .run();
      tx.insert(mediaFile).values(rows).run();
      tx.update(media)
        .set({
          status: "ready",
          ...(out.type ? { type: out.type } : {}), // der Server ist beim Format maßgeblich, nicht der Client
          publishedAt: cur.publishedAt ?? now(), // nur beim ersten Übergang
          error: null,
          width: out.width,
          height: out.height,
          durationMs: out.durationMs,
          updatedAt: now(),
        })
        .where(eq(media.id, m.id))
        .run();
      tx.update(job)
        .set({ status: "done", lockedAt: null, error: null })
        .where(eq(job.id, j.id))
        .run();
      reindexMedia(tx, m.id);
      return true;
    });
    if (!done) throw new JobError("media_gone", false);
  } catch (e) {
    await Promise.all(keys.map((k) => d.storage.delete(k).catch(() => undefined)));
    throw e;
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  await removeUpload(d.uploadDir, m.id);
}

const CLEANUP_EVERY_MS = 10 * 60_000;
const POLL_MS = 2000;

/** Läuft bis `signal` abbricht; ein Fehler in einer Runde beendet die Schleife nicht. */
export async function loop(d: Deps, signal: AbortSignal): Promise<void> {
  let lastCleanup = 0;
  while (!signal.aborted) {
    let ran = false;
    try {
      if (Date.now() - lastCleanup >= CLEANUP_EVERY_MS) {
        lastCleanup = Date.now();
        const r = await cleanupUploads(d.db, d.uploadDir, new Date());
        if (r.finished || r.discarded)
          log(`Aufräumen: ${r.finished} übernommen, ${r.discarded} verworfen`);
      }
      ran = await runOne(d, signal);
    } catch (e) {
      console.error("[worker] Schleifenfehler", e instanceof Error ? e.name : "unbekannt");
    }
    if (!ran) await sleep(POLL_MS, undefined, { signal }).catch(() => undefined);
  }
}
