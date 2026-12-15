import { join } from "node:path";
import { serve } from "@hono/node-server";
import { loadEnv } from "@hysocial/config";
import {
  ensureSearchIndex,
  openDb,
  purgeAi,
  purgePasswordResets,
  purgeRateLimit,
  purgeStats,
} from "@hysocial/db";
import { createStorage } from "@hysocial/storage";
import { createApp } from "./app.ts";
import { createHubNotify } from "./hub-notify.ts";
import { smtpSender } from "./mail.ts";

let env;
try {
  env = loadEnv();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

const db = openDb(join(env.DATA_DIR, "hysocial.db"));
if (ensureSearchIndex(db)) console.log("Suchindex neu aufgebaut");
purgeStats(db);
purgeRateLimit(db);
purgePasswordResets(db);
purgeAi(db);
const hub = createHubNotify(env, db);
hub.resume();
serve(
  {
    fetch: createApp(env, db, { sendMail: smtpSender(env), storage: createStorage(env), hub })
      .fetch,
    port: env.PORT,
  },
  (info) => console.log(`API läuft auf Port ${info.port}`),
);
