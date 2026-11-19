import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema.ts";

export * from "./schema.ts";
export * from "./search.ts";
export * from "./rate-limit.ts";
export * from "./stats.ts";
export * from "./backup.ts";
export type Db = ReturnType<typeof openDb>;

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

/** Öffnet die DB (":memory:" für Tests), aktiviert WAL + Fremdschlüssel und migriert. */
export function openDb(file: string) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000"); // explizit, nicht vom Bibliotheks-Default abhängig
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder });
  // Einzige Zeile von setup_state; idempotent.
  sqlite.prepare("INSERT OR IGNORE INTO setup_state (id) VALUES (1)").run();
  return db;
}
