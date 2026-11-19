// Einmaliger Lauf: pnpm --filter @hysocial/worker backup  (oder: docker compose exec worker pnpm backup)
import { join } from "node:path";
import { loadEnv } from "@hysocial/config";
import { openDb, runBackup } from "@hysocial/db";

const env = loadEnv();
const db = openDb(join(env.DATA_DIR, "hysocial.db"));
try {
  const b = runBackup(db, join(env.DATA_DIR, "backups"), env.BACKUP_KEEP);
  console.log(`Backup ${b.name} (${b.sizeBytes} Bytes)`);
} catch (e) {
  console.error("Backup fehlgeschlagen:", e instanceof Error ? e.name : "unbekannt");
  process.exitCode = 1;
} finally {
  db.$client.close();
}
