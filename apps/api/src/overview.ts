import { statSync } from "node:fs";
import { join } from "node:path";
import { and, eq, gte, inArray, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { media, mediaFile, type Db } from "@hysocial/db";
import { mediaViews, type Vars } from "./media/shared.ts";
import type { MediaRoutesEnv } from "./media/routes.ts";

/** Wie der Compose-Healthcheck: der Worker schreibt alle 10 s worker.heartbeat; älter als 60 s oder fehlend = steht. */
export const WORKER_STALL_MS = 60_000;
const WEEK_MS = 7 * 86_400_000;

/** Zahlen für die Übersicht der Verwaltung: ein Aufruf statt vieler Listen. Keine Aufrufe oder Wiedergaben. */
export function overviewRoutes(env: MediaRoutesEnv, db: Db) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);

  r.get("/overview", authed, (c) => {
    const now = Date.now();
    const count = (...where: SQL[]) =>
      db
        .select({ n: sql<number>`count(*)` })
        .from(media)
        .where(and(...where))
        .get()!.n;
    const live = [eq(media.status, "ready"), eq(media.visibility, "public")];
    const bytes = db
      .select({ type: media.type, n: sql<number>`coalesce(sum(${mediaFile.sizeBytes}), 0)` })
      .from(mediaFile)
      .innerJoin(media, eq(media.id, mediaFile.mediaId))
      .groupBy(media.type)
      .all();
    const sum = (...t: string[]) =>
      bytes.filter((b) => t.includes(b.type)).reduce((a, b) => a + b.n, 0);
    let beat = 0;
    try {
      beat = statSync(join(env.DATA_DIR, "worker.heartbeat")).mtimeMs;
    } catch {
      // keine Datei: der Worker lief nie oder ist nicht erreichbar
    }
    return c.json({
      published: count(...live),
      publishedWeek: count(...live, gte(media.publishedAt, new Date(now - WEEK_MS))),
      processing: count(inArray(media.status, ["uploading", "processing"])),
      failed: count(eq(media.status, "failed")),
      storage: { videos: sum("video", "reel"), images: sum("image"), audio: sum("podcast") },
      worker: now - beat > WORKER_STALL_MS ? "stalled" : "ok",
    });
  });

  return r;
}
