import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { describe, expect, it } from "vitest";
import { openDb, owner } from "./index.ts";

const drizzleDir = new URL("../drizzle", import.meta.url).pathname;

describe("openDb", () => {
  it("setzt busy_timeout explizit auf 5000 ms", () => {
    const db = openDb(":memory:");
    expect(db.$client.pragma("busy_timeout", { simple: true })).toBe(5000);
  });
});

describe("Migrationen", () => {
  it("laufen auf leerer DB und sind idempotent", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const file = join(dir, "a.db");
    openDb(file).$client.close();
    const db = openDb(file);
    const tables = db.$client
      .prepare("select name from sqlite_master where type='table'")
      .all() as { name: string }[];
    expect(tables.map((t) => t.name)).toEqual(
      expect.arrayContaining(["media", "media_file", "job"]),
    );
  });

  it("laufen auf einer M0-DB und erhalten deren Daten", () => {
    const dir = mkdtempSync(join(tmpdir(), "hy-db-"));
    const m0 = join(dir, "m0");
    cpSync(drizzleDir, m0, { recursive: true });
    const journalFile = join(m0, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalFile, "utf8"));
    journal.entries = journal.entries.slice(0, 1); // nur 0000 = Stand M0
    writeFileSync(journalFile, JSON.stringify(journal));
    const file = join(dir, "m0.db");
    const sqlite = new Database(file);
    migrate(drizzle(sqlite), { migrationsFolder: m0 });
    sqlite
      .prepare("insert into owner (id, name, email, created_at) values ('o1','Sam','s@x.de',1)")
      .run();
    sqlite.close();

    const db = openDb(file);
    expect(db.select().from(owner).all()).toHaveLength(1);
    expect(db.$client.prepare("select count(*) c from media").get()).toEqual({ c: 0 });
  });
});
