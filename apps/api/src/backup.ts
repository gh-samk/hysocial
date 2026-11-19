import { join } from "node:path";
import { Hono } from "hono";
import type { Env } from "@hysocial/config";
import {
  BackupBusyError,
  listBackups,
  readStatus,
  runBackup,
  type BackupItem,
  type Db,
} from "@hysocial/db";
import { mediaViews, type Vars } from "./media/shared.ts";
import type { SessionEnv } from "./session.ts";

export type BackupEnv = SessionEnv &
  Pick<Env, "APP_URL" | "DATA_DIR"> &
  Partial<Pick<Env, "BACKUP_KEEP">>;

/** Nur Zeitpunkt und Größe: die Sicherungen sind vertraulich (Hashes) und werden nie ausgeliefert. */
export function backupRoutes(env: BackupEnv, db: Db) {
  const r = new Hono<Vars>();
  const { authed } = mediaViews(env, db);
  const dir = join(env.DATA_DIR, "backups");
  const keep = env.BACKUP_KEEP ?? 7;

  r.get("/backup/status", authed, (c) =>
    c.json({ keep, items: listBackups(dir), last: readStatus(dir) }),
  );

  r.post("/backup/run", authed, (c) => {
    if (keep < 1) return c.json({ error: "disabled" }, 409);
    try {
      const { createdAt, sizeBytes } = runBackup(db, dir, keep);
      return c.json({ item: { createdAt, sizeBytes } satisfies BackupItem });
    } catch (e) {
      if (e instanceof BackupBusyError) return c.json({ error: "busy" }, 409);
      console.error("Backup fehlgeschlagen:", e instanceof Error ? e.name : "unbekannt");
      return c.json({ error: "backup_failed" }, 500);
    }
  });
  return r;
}
