import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadEnv } from "@hysocial/config";
import {
  BackupBusyError,
  openDb,
  purgeAi,
  purgePasswordResets,
  purgeRateLimit,
  purgeStats,
} from "@hysocial/db";
import { createStorage } from "@hysocial/storage";
import { runScheduledBackup } from "../../api/src/backup-target.ts";
import { processMedia } from "./process/index.ts";
import { loop } from "./run.ts";

let env;
try {
  env = loadEnv();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const db = openDb(join(env.DATA_DIR, "hysocial.db"));
const ac = new AbortController();
for (const sig of ["SIGTERM", "SIGINT"] as const) process.once(sig, () => ac.abort());

// Compose-Healthcheck prüft das Alter dieser Datei.
const heartbeatFile = join(env.DATA_DIR, "worker.heartbeat");
const beat = () =>
  writeFile(heartbeatFile, String(Date.now())).catch((e) => console.error("[worker] Heartbeat", e));
await beat();
const beater = setInterval(beat, 10_000);

// Statistik-Aufbewahrung (730 Tage): beim Start und danach täglich.
const purge = () => {
  try {
    purgeStats(db);
  } catch (e) {
    console.error("[worker] Statistik aufräumen", e instanceof Error ? e.name : "unbekannt");
  }
};
purge();
const purger = setInterval(purge, 24 * 3600_000);

// Rate-Limit-Zähler und alte Reset-Tokens: abgelaufene Zeilen alle 10 min löschen.
const purgeLimits = () => {
  try {
    purgeRateLimit(db);
    purgePasswordResets(db);
    purgeAi(db);
  } catch (e) {
    console.error("[worker] Rate-Limit aufräumen", e instanceof Error ? e.name : "unbekannt");
  }
};
purgeLimits();
const limitPurger = setInterval(purgeLimits, 10 * 60_000);

// Backup: beim Start und danach stündlich prüfen, ob die neueste Sicherung des Ziels (Server oder S3) älter als 23 h ist
// (BACKUP_KEEP=0 = aus). Fehler landen nur als Code in status.json und im Log, nie mit Meldung.
const backup = async () => {
  if (env.BACKUP_KEEP < 1) return;
  try {
    const b = await runScheduledBackup(env, db, env.BACKUP_KEEP);
    if (b) console.log(`[worker] Backup ${b.name} (${b.sizeBytes} Bytes, ${b.location})`);
  } catch (e) {
    if (!(e instanceof BackupBusyError))
      console.error("[worker] Backup fehlgeschlagen", e instanceof Error ? e.name : "unbekannt");
  }
};
void backup();
const backuper = setInterval(() => void backup(), 3600_000);

console.log("[worker] gestartet");
await loop(
  {
    db,
    storage: createStorage(env),
    uploadDir: join(env.DATA_DIR, "tmp", "uploads"),
    workDir: join(env.DATA_DIR, "tmp", "work"),
    process: processMedia,
  },
  ac.signal,
);
clearInterval(beater);
clearInterval(purger);
clearInterval(limitPurger);
clearInterval(backuper);
db.$client.close();
console.log("[worker] beendet");
