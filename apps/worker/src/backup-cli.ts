// Einmaliger Lauf: pnpm --filter @hysocial/worker backup  (oder: docker compose exec worker pnpm backup)
import { join } from "node:path";
import { loadEnv } from "@hysocial/config";
import { openDb } from "@hysocial/db";
import { runConfiguredBackup } from "../../api/src/backup-target.ts";

const env = loadEnv();
const db = openDb(join(env.DATA_DIR, "hysocial.db"));
try {
  const b = await runConfiguredBackup(env, db, env.BACKUP_KEEP);
  console.log(`Backup ${b.name} (${b.sizeBytes} Bytes, ${b.location})`);
} catch (e) {
  console.error("Backup fehlgeschlagen:", e instanceof Error ? e.name : "unbekannt");
  process.exitCode = 1;
} finally {
  db.$client.close();
}
