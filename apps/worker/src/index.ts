import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadEnv } from "@hysocial/config";
import { openDb } from "@hysocial/db";
import { createStorage } from "@hysocial/storage";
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
db.$client.close();
console.log("[worker] beendet");
